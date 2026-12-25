/**
 * The 3D manta's scene and render loop, with no React and no direct three.js import: the
 * caller injects `three` and the model loader, so the lifecycle (one loop, cancelled and
 * disposed on unmount, paused in the background, one still frame for reduced motion, a
 * fallback when anything fails) is unit-tested with fakes. The supplied GLB is used as is:
 * its vertex colours, white material factor and smooth normals; only the morph weights and
 * the body's height move (see mantaMorph).
 */

import {
  cheerFrame,
  CHEER_SECONDS,
  clamp,
  frameSeconds,
  moodDrive,
  moodPose,
  smoothLevel,
  type MantaMood,
} from './mantaMotion';
import { MORPH_NAMES, morphFrame, advanceSwim } from './mantaMorph';

export interface RunnerDeps {
  three: any;
  /** Resolves the parsed glTF (`{ scene }`); rejects when the model cannot be read. */
  loadModel: () => Promise<any>;
  raf: (cb: (t: number) => void) => number;
  caf: (id: number) => void;
}

export interface RunnerOptions {
  gl: any;
  /** The microphone's eased 0..1 level, read once per frame. */
  getLevel: () => number;
  onFail: (error: unknown) => void;
  /** Called once, after the first frame has been drawn (the model is on screen). */
  onFirstFrame?: () => void;
}

export interface MantaRunner {
  setMood: (mood: MantaMood) => void;
  setActive: (active: boolean) => void;
  setReduced: (reduced: boolean) => void;
  /** Debug only: hold one morph at full weight (0..6) with the rest at zero; null releases it. */
  setDebugMorph: (index: number | null) => void;
  /** A one-off show of joy: a hop for a new entry (small), a rise and spin for a save (big). */
  cheer: (big: boolean) => void;
  /** Draws the rest pose without presenting it, so a snapshot can read it (the next frame presents). */
  drawStill: () => void;
  dispose: () => void;
}

/** The camera from the brief, and where the model sits in view. */
export const CAMERA = { position: [1.9, 2.9, -5.1], lookAt: [0, -0.15, 0.2], fov: 30 } as const;
/** How much of the half-view the model may fill; the rest is margin around the wingspan. */
export const FIT_MARGIN = 0.84;

/**
 * The camera distance at which the model's widest projected extent is `margin` of the half
 * view. `extentAt(d)` projects the model from distance `d` and returns its largest |ndc|.
 */
export function fitDistance(
  extentAt: (distance: number) => number,
  start: number,
  margin = FIT_MARGIN,
): number {
  let d = start;
  for (let i = 0; i < 8; i++) {
    const extent = extentAt(d);
    if (!(extent > 0)) break;
    const next = Math.min(60, Math.max(2, (d * extent) / margin));
    if (Math.abs(next - d) < 0.005) return next;
    d = next;
  }
  return d;
}

/**
 * The GLView layout that keeps the drawing buffer at or under `cap` device pixels per point.
 * The cap is high on purpose: a smaller view scaled up is not honoured by Android's GL surface
 * (it drew small and soft), so only an absurd density is ever reduced.
 */
export function glLayout(
  width: number,
  height: number,
  devicePixelRatio: number,
  cap = 4,
): { width: number; height: number; scale: number } {
  const k = devicePixelRatio > cap ? cap / devicePixelRatio : 1;
  return { width: width * k, height: height * k, scale: 1 / k };
}

function disposeTree(root: any): void {
  root?.traverse?.((o: any) => {
    o.geometry?.dispose?.();
    const materials = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of materials) {
      for (const key of Object.keys(m)) m[key]?.isTexture && m[key].dispose?.();
      m.dispose?.();
    }
  });
}

export function createMantaRunner(deps: RunnerDeps, opts: RunnerOptions): MantaRunner {
  const T = deps.three;
  const gl = opts.gl;
  let disposed = false;
  let failed = false;
  let active = true;
  let reduced = false;
  let ready = false;
  let rafId: number | null = null;
  let lastT: number | null = null;
  let debug: number | null = null;
  let phase = 1.2;
  let clock = 0;
  let voice = 0;
  let motion = 1;
  let lift = 0;
  let drive = moodDrive('idle');
  let mood: MantaMood = 'idle';
  // The posture eases toward each mood's pose, so a change of mood never snaps.
  const pose = { yaw: 0, roll: 0, pitch: 0, rise: 0 };
  let cheerT = -1;
  // The model's own glide clip, when it has one: it drives the fins instead of the morph weights.
  let mixer: any = null;
  let holder: any = null;
  let cheerBig = false;
  let baseRoll = 0;
  let baseYaw = 0;
  let baseX = 0;
  let baseXPos = 0;
  let renderer: any = null;
  let scene: any = null;
  let camera: any = null;
  let model: any = null;
  let baseY = 0;
  const meshes: { mesh: any; index: number[] }[] = [];
  // Meshes the clip animates: their fin weights are scaled by the voice after each clip step.
  const clipMeshes: any[] = [];

  const stop = (): void => {
    if (rafId !== null) deps.caf(rafId);
    rafId = null;
    lastT = null;
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    stop();
    disposeTree(scene);
    renderer?.dispose?.();
    meshes.length = 0;
    clipMeshes.length = 0;
    mixer?.stopAllAction?.();
    mixer = holder = null;
    scene = camera = model = renderer = null;
  };

  const fail = (error: unknown): void => {
    if (failed || disposed) return;
    failed = true;
    dispose();
    opts.onFail(error);
  };

  const draw = (weights: number[], bobY: number, present = true): void => {
    if (disposed || !renderer) return;
    for (const { mesh, index } of meshes) {
      const target = mesh.morphTargetInfluences;
      if (target)
        for (let i = 0; i < index.length; i++) target[index[i] as number] = weights[i] ?? 0;
    }
    if (holder) holder.position.y = baseY + bobY;
    renderer.render(scene, camera);
    if (present) gl.endFrameEXP?.();
  };

  const stillFrame = (): void => {
    const f = morphFrame(1.2, 0, 0, 0.5, 0);
    draw(f.weights, f.bobY);
  };

  const debugFrame = (): boolean => {
    if (debug === null) return false;
    draw(
      MORPH_NAMES.map((_, i) => (i === debug ? 1 : 0)),
      0,
    );
    return true;
  };

  const tick = (t: number): void => {
    rafId = null;
    if (disposed || !active || reduced || !ready) return;
    rafId = deps.raf(tick);
    const dt = frameSeconds(lastT === null ? 16 : t - lastT);
    lastT = t;
    if (debugFrame()) return;
    clock += dt;
    const target = drive.mic ? clamp(opts.getLevel()) : drive.level;
    voice = smoothLevel(voice, target, dt);
    motion += (drive.motion - motion) * (1 - Math.exp(-4 * dt));
    lift += (drive.lift - lift) * (1 - Math.exp(-3 * dt));
    let joy = cheerFrame(-1, false);
    if (cheerT >= 0) {
      cheerT += dt;
      joy = cheerFrame(cheerT, cheerBig);
      if (cheerT >= (cheerBig ? CHEER_SECONDS.big : CHEER_SECONDS.small)) cheerT = -1;
    }
    const flapVoice = clamp(voice + joy.flap);
    phase = advanceSwim(phase, dt, flapVoice, Math.max(motion, joy.flap));
    // The clip glides faster with the voice and with joy, slower when the mood is quiet.
    mixer?.update(dt * (0.7 + 1.5 * flapVoice) * (0.3 + 0.7 * Math.max(motion, joy.flap)));
    // Louder voice, deeper strokes: the clip sets absolute weights each step, so this never compounds.
    const depth = 0.55 + 1.1 * flapVoice;
    for (const m of clipMeshes) {
      const w = m.morphTargetInfluences;
      for (let i = 0; i < w.length; i++) w[i] *= depth;
    }
    const f = morphFrame(phase, flapVoice, clock, Math.max(motion, joy.flap), lift);
    const want = moodPose(mood, clock);
    const k = 1 - Math.exp(-3.5 * dt);
    pose.yaw += (want.yaw - pose.yaw) * k;
    pose.roll += (want.roll - pose.roll) * k;
    pose.pitch += (want.pitch - pose.pitch) * k;
    pose.rise += (want.rise - pose.rise) * k;
    // A save twirls about the vertical axis (reads at any model orientation); a hop only tilts.
    if (holder?.rotation) {
      holder.rotation.y = baseYaw + pose.yaw + (cheerBig ? joy.roll : 0);
      holder.rotation.z = baseRoll + pose.roll + (cheerBig ? joy.bank : joy.roll);
      holder.rotation.x = baseX + pose.pitch + joy.pitch;
      holder.position.x = baseXPos + joy.shift;
      holder.scale?.setScalar?.(joy.scale);
    }
    draw(f.weights, f.bobY + joy.hop + pose.rise);
  };

  /** Starts the loop, or draws the one still frame when it must not move. */
  const schedule = (): void => {
    if (disposed || !ready) return;
    if (debug !== null) {
      debugFrame();
      return;
    }
    if (reduced) {
      stop();
      stillFrame();
      return;
    }
    if (active && rafId === null) rafId = deps.raf(tick);
  };

  try {
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    const canvas = {
      width: w,
      height: h,
      clientWidth: w,
      clientHeight: h,
      style: {},
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
    renderer = new T.WebGLRenderer({ canvas, context: gl, antialias: true, alpha: true });
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.NeutralToneMapping ?? T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(CAMERA.fov, w / h, 0.1, 100);
    camera.position.set(...CAMERA.position);
    camera.lookAt(...CAMERA.lookAt);
    // Soft key upper-front-left (the model faces -Z; the camera's left is +X), a moderate
    // fill from the right, a pale-blue rim from behind, and a low hemisphere ambient.
    const key = new T.DirectionalLight(0xffffff, 2.6);
    key.position.set(3.5, 5, -4);
    const fill = new T.DirectionalLight(0xffffff, 1.0);
    fill.position.set(-4, 2, -2.5);
    const rim = new T.DirectionalLight(0x9fd0ff, 1.8);
    rim.position.set(0.5, 3, 5);
    scene.add(key, fill, rim, new T.HemisphereLight(0xeaf4ff, 0xbcd4ec, 0.9));
  } catch (error) {
    fail(error);
  }

  if (!failed) {
    deps
      .loadModel()
      .then((gltf) => {
        if (disposed) {
          disposeTree(gltf?.scene);
          return;
        }
        model = gltf.scene;
        const clip = gltf.animations?.[0];
        if (clip && T.AnimationMixer) {
          mixer = new T.AnimationMixer(model);
          mixer.clipAction(clip).play();
          mixer.update(0);
        }
        // Bob and cheer move a holder, so they never fight a clip that animates the model's root.
        holder = T.Group ? new T.Group() : model;
        if (holder !== model) holder.add(model);
        scene.add(holder);
        model.traverse((o: any) => {
          if (!o.isMesh || !o.morphTargetInfluences) return;
          if (mixer) clipMeshes.push(o);
          else {
            const dict = o.morphTargetDictionary ?? {};
            meshes.push({ mesh: o, index: MORPH_NAMES.map((n, i) => dict[n] ?? i) });
          }
        });
        baseY = holder.position.y;
        baseXPos = holder.position.x ?? 0;
        baseX = holder.rotation?.x ?? 0;
        baseRoll = holder.rotation?.z ?? 0;
        baseYaw = holder.rotation?.y ?? 0;
        scene.updateMatrixWorld(true);
        const box = new T.Box3().setFromObject(model);
        const look = new T.Vector3(...CAMERA.lookAt);
        const dir = new T.Vector3(...CAMERA.position).sub(look).normalize();
        // Fit to the real vertices (every sixth), not the bounding box's empty corners; fall back to
        // the box when a mesh has no readable positions.
        const corners: any[] = [];
        model.traverse((o: any) => {
          const pos = o.isMesh ? o.geometry?.attributes?.position : null;
          if (!pos) return;
          for (let i = 0; i < pos.count; i += 6) {
            corners.push(new T.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld));
          }
        });
        if (corners.length === 0) {
          for (let i = 0; i < 8; i++) {
            corners.push(
              new T.Vector3(
                i & 1 ? box.max.x : box.min.x,
                i & 2 ? box.max.y : box.min.y,
                i & 4 ? box.max.z : box.min.z,
              ),
            );
          }
        }
        const extentAt = (d: number): number => {
          camera.position.copy(look).addScaledVector(dir, d);
          camera.lookAt(look);
          camera.updateMatrixWorld(true);
          camera.updateProjectionMatrix();
          let m = 0;
          for (const c of corners) {
            const p = c.clone().project(camera);
            m = Math.max(m, Math.abs(p.x), Math.abs(p.y));
          }
          return m;
        };
        const d = fitDistance(extentAt, look.distanceTo(new T.Vector3(...CAMERA.position)));
        extentAt(d);
        ready = true;
        stillFrame();
        opts.onFirstFrame?.();
        schedule();
      })
      .catch(fail);
  }

  return {
    drawStill: () => {
      if (!ready) return;
      const f = morphFrame(1.2, 0, 0, 0.5, 0);
      draw(f.weights, f.bobY, false);
    },
    setMood: (next) => {
      mood = next;
      drive = moodDrive(next);
    },
    setActive: (next) => {
      active = next;
      if (!next) stop();
      else schedule();
    },
    setReduced: (next) => {
      reduced = next;
      schedule();
    },
    cheer: (big) => {
      if (reduced) return;
      // A big cheer is never cut short by a small one.
      if (cheerT >= 0 && cheerBig && !big) return;
      cheerT = 0;
      cheerBig = big;
      schedule();
    },
    setDebugMorph: (index) => {
      debug = index;
      stop();
      schedule();
    },
    dispose,
  };
}
