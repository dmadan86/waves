import { describe, expect, it, vi } from 'vitest';

import { createMantaRunner, fitDistance, glLayout } from '../src/lib/voice/mantaRunner';

/** A small fake of the three.js surface the runner uses, recording what it is asked to do. */
function fakeThree() {
  const log = { renderers: [] as any[], disposed: [] as string[] };
  class V {
    constructor(
      public x = 0,
      public y = 0,
      public z = 0,
    ) {}
    sub() {
      return this;
    }
    normalize() {
      return this;
    }
    clone() {
      return new V(this.x, this.y, this.z);
    }
    copy() {
      return this;
    }
    addScaledVector() {
      return this;
    }
    distanceTo() {
      return 9;
    }
    project() {
      return new V(0.2, 0.2, 0);
    }
  }
  class Obj {
    children: any[] = [];
    position: any = { y: 0, set: () => undefined, copy: () => undefined };
    add(...o: any[]) {
      this.children.push(...o);
    }
    traverse(fn: (o: any) => void) {
      fn(this);
      this.children.forEach((c) => c.traverse?.(fn));
    }
    updateMatrixWorld() {}
  }
  const T = {
    SRGBColorSpace: 'srgb',
    NeutralToneMapping: 7,
    Vector3: V,
    Box3: class {
      min = new V(-1, -1, -1);
      max = new V(1, 1, 1);
      setFromObject() {
        return this;
      }
    },
    Scene: Obj,
    PerspectiveCamera: class extends Obj {
      position = {
        set: () => undefined,
        copy: () => ({ addScaledVector: () => undefined }),
        addScaledVector: () => undefined,
        y: 0,
      };
      lookAt() {}
      updateProjectionMatrix() {}
    },
    DirectionalLight: class extends Obj {},
    HemisphereLight: class extends Obj {},
    WebGLRenderer: class {
      render = vi.fn();
      dispose = vi.fn(() => void log.disposed.push('renderer'));
      setPixelRatio = vi.fn();
      setSize = vi.fn();
      setClearColor = vi.fn();
      constructor(public opts: any) {
        log.renderers.push(this);
      }
    },
  };
  return { T, log };
}

function fakeModel(log: { disposed: string[] }) {
  const mesh: any = {
    isMesh: true,
    morphTargetInfluences: new Array(7).fill(0),
    morphTargetDictionary: {},
    geometry: { dispose: () => log.disposed.push('geometry') },
    material: { dispose: () => log.disposed.push('material') },
    position: { y: 0 },
    children: [],
    traverse(fn: (o: any) => void) {
      fn(mesh);
    },
  };
  return { scene: Object.assign(mesh, {}), mesh };
}

function setup(over: { loadModel?: () => Promise<any>; reject?: boolean } = {}) {
  const { T, log } = fakeThree();
  const model = fakeModel(log);
  let next = 1;
  const pending = new Map<number, (t: number) => void>();
  const cancelled: number[] = [];
  const deps = {
    three: T,
    loadModel:
      over.loadModel ??
      (() => (over.reject ? Promise.reject(new Error('bad glb')) : Promise.resolve(model))),
    raf: (cb: (t: number) => void) => {
      const id = next++;
      pending.set(id, cb);
      return id;
    },
    caf: (id: number) => {
      cancelled.push(id);
      pending.delete(id);
    },
  };
  const gl = { drawingBufferWidth: 800, drawingBufferHeight: 500, endFrameEXP: vi.fn() };
  const onFail = vi.fn();
  const onFirstFrame = vi.fn();
  const level = { v: 0 };
  const runner = createMantaRunner(deps, { gl, getLevel: () => level.v, onFail, onFirstFrame });
  const frame = (t: number) => {
    const [id, cb] = [...pending][0] ?? [];
    if (cb) {
      pending.delete(id!);
      cb(t);
    }
  };
  const flush = () => new Promise((r) => setTimeout(r, 0));
  return { runner, log, model, gl, onFail, onFirstFrame, level, pending, cancelled, frame, flush };
}

describe('manta runner lifecycle', () => {
  it('draws a still frame on load, then loops one frame at a time', async () => {
    const s = setup();
    await s.flush();
    const renderer = s.log.renderers[0];
    expect(renderer.render).toHaveBeenCalledTimes(1);
    expect(s.pending.size).toBe(1);
    s.frame(16);
    s.frame(32);
    expect(renderer.render).toHaveBeenCalledTimes(3);
    expect(s.pending.size).toBe(1);
    expect(s.gl.endFrameEXP).toHaveBeenCalledTimes(3);
    s.runner.dispose();
  });

  it('draws a still for the saved picture without presenting it', async () => {
    const s = setup();
    s.runner.drawStill(); // before the model is ready: nothing to draw
    await s.flush();
    const renderer = s.log.renderers[0];
    s.runner.drawStill();
    expect(renderer.render).toHaveBeenCalledTimes(2);
    expect(s.gl.endFrameEXP).toHaveBeenCalledTimes(1);
    s.runner.dispose();
  });

  it('reports the first frame once, after it is drawn', async () => {
    const s = setup();
    expect(s.onFirstFrame).not.toHaveBeenCalled();
    await s.flush();
    expect(s.onFirstFrame).toHaveBeenCalledTimes(1);
    s.frame(16);
    s.frame(32);
    expect(s.onFirstFrame).toHaveBeenCalledTimes(1);
    s.runner.dispose();
  });

  it('writes the seven morph weights from the level, in the asset order', async () => {
    const s = setup();
    await s.flush();
    s.runner.setMood('listening');
    s.level.v = 1;
    for (let t = 16; t < 400; t += 16) s.frame(t);
    const w = s.model.mesh.morphTargetInfluences as number[];
    expect(w).toHaveLength(7);
    expect(Math.max(...w.slice(0, 4))).toBeGreaterThan(0.05);
    s.runner.dispose();
  });

  it('cancels the loop and disposes geometry, material and renderer on unmount', async () => {
    const s = setup();
    await s.flush();
    expect(s.pending.size).toBe(1);
    s.runner.dispose();
    expect(s.pending.size).toBe(0);
    expect(s.cancelled.length).toBe(1);
    expect(s.log.disposed).toEqual(expect.arrayContaining(['geometry', 'material', 'renderer']));
    s.runner.dispose();
    expect(s.log.disposed.filter((d) => d === 'renderer')).toHaveLength(1);
  });

  it('a model that loads after unmount is disposed and never drawn', async () => {
    let resolve!: (v: any) => void;
    const s = setup({ loadModel: () => new Promise((r) => (resolve = r)) });
    s.runner.dispose();
    resolve(s.model);
    await s.flush();
    expect(s.log.renderers[0].render).not.toHaveBeenCalled();
    expect(s.log.disposed).toContain('geometry');
    expect(s.pending.size).toBe(0);
  });

  it('pauses in the background and resumes when active', async () => {
    const s = setup();
    await s.flush();
    s.runner.setActive(false);
    expect(s.pending.size).toBe(0);
    s.runner.setActive(true);
    expect(s.pending.size).toBe(1);
    s.runner.dispose();
  });

  it('reduced motion draws one still frame and runs no loop', async () => {
    const s = setup();
    await s.flush();
    const renderer = s.log.renderers[0];
    s.runner.setReduced(true);
    expect(s.pending.size).toBe(0);
    const drawn = renderer.render.mock.calls.length;
    expect(drawn).toBeGreaterThanOrEqual(2);
    s.runner.setActive(false);
    s.runner.setActive(true);
    expect(s.pending.size).toBe(0);
    s.runner.setReduced(false);
    expect(s.pending.size).toBe(1);
    s.runner.dispose();
  });

  it('debug holds one morph at full weight and stops the loop', async () => {
    const s = setup();
    await s.flush();
    s.runner.setDebugMorph(3);
    expect(s.pending.size).toBe(0);
    expect(s.model.mesh.morphTargetInfluences).toEqual([0, 0, 0, 1, 0, 0, 0]);
    s.runner.setDebugMorph(null);
    expect(s.pending.size).toBe(1);
    s.runner.dispose();
  });
});

describe('manta runner fallback', () => {
  it('reports once and disposes when the model cannot be read', async () => {
    const s = setup({ reject: true });
    await s.flush();
    expect(s.onFail).toHaveBeenCalledTimes(1);
    expect(s.log.disposed).toContain('renderer');
    expect(s.pending.size).toBe(0);
  });

  it('reports when the GL context cannot make a renderer', () => {
    const { T } = fakeThree();
    T.WebGLRenderer = class {
      constructor() {
        throw new Error('no context');
      }
    } as any;
    const onFail = vi.fn();
    const runner = createMantaRunner(
      {
        three: T,
        loadModel: () => new Promise(() => undefined),
        raf: () => 1,
        caf: () => undefined,
      },
      { gl: { drawingBufferWidth: 1, drawingBufferHeight: 1 }, getLevel: () => 0, onFail },
    );
    expect(onFail).toHaveBeenCalledTimes(1);
    runner.dispose();
  });
});

describe('fit and layout', () => {
  it('moves the camera until the widest extent fills the margin', () => {
    // A model whose projected half-extent is 3.2 / distance.
    const d = fitDistance((dist) => 3.2 / dist, 5, 0.8);
    expect(3.2 / d).toBeCloseTo(0.8, 2);
  });
  it('draws at full density, reducing only an absurd one', () => {
    expect(glLayout(300, 190, 3)).toEqual({ width: 300, height: 190, scale: 1 });
    const l = glLayout(300, 190, 5);
    expect(l.width).toBeCloseTo(240, 6);
    expect(l.scale).toBeCloseTo(1.25, 6);
  });
});
