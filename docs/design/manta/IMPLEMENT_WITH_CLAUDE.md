# Replace the flat Tell Waves manta with the real 3D asset

## Claude Code task

The previous implementation looks like a flat front-facing illustration. Do not redesign or recreate the manta using SVG, gradients, canvas paths, or a static image. Instead integrate the provided **Waves_Blue_Manta.glb** into the existing Waves mobile app using a real 3D renderer that supports glTF morph targets (blend shapes).

The GLB was generated from the geometry of the earlier approved interactive prototype. It includes the rounded volume, blue upper body, ice-blue underside, 3D eyes, smile, cephalic fins, tail, smooth normals, vertex colors, and seven named morph targets. This is the asset to use, not merely a picture to imitate.

## Package

- Waves_Blue_Manta.glb — production-candidate 3D mesh, glTF 2.0 binary.
- Blue_Manta_Studio.blend — editable Blender scene with the provided model, morph targets, camera and soft studio lights. Open it to inspect the intended depth and materials.
- Blue_Manta_3D_Preview.png — actual render of the GLB in the accompanying studio scene.
- build_manta.py — reproducible original geometry and GLB exporter (Python/NumPy).
- render_asset.py — Blender preview scene generator.
- original-reference.html — earlier interactive prototype for intended behaviour.
- original-reference-render.png — image of the earlier procedural preview.

## Strict visual requirements

1. Render the GLB as real perspective geometry; do NOT turn it into a picture-plane/card.
2. Preserve its blue porcelain vertex colors with a #0A66C2 brand base; do not multiply its vertex colors by another blue material. The glTF material base factor is intentionally white. Use the embedded vertex colors.
3. Preserve the model's glossy navy eyes, light underside, small friendly smile and rounded fins. Keep all meshes/materials and smooth normals. Avoid flat shading, unlit materials and darkening by double color multiplication.
4. Use physically plausible soft area-equivalent lighting or a lightweight local environment map: large soft key from upper front-left, moderate fill from right, pale blue rim from behind. No intense neon glow. Keep the app theme neutral; use a white or light-neutral background in light mode.
5. The model uses +Y up and its face points along -Z. Frame it at a three-quarter angle: camera azimuth approximately 18–24° off the front, elevation 24–29°. Starting camera position [1.9, 2.9, -5.1] and look-at [0, -0.15, 0.2] in model units; adjust distance/FOV to show the entire wingspan. Use the supplied Blender scene as the lighting/pose reference.
6. Allow clear margin around the full wingspan at phone widths. The mascot should appear floating in the scene with depth, not pressed flat against the background. Do not stretch the model to fit; preserve aspect ratio and uniform scale.
7. Use dynamic, subtle ground ripples below the model if desired; don't overlay redundant equaliser bars. Ripples and animation are driven by the current audio amplitude.

## Integration

- First inspect the existing mobile stack. Reuse its existing supported 3D renderer if it can load glTF/GLB with PBR materials, vertex colors, normals and morph targets. If not, propose a renderer that can do all four and measure bundle/CPU/GPU implications. Do not silently replace the asset with a 2D illustration.
- Bundle the GLB locally: no internet dependency, raw audio transmission or extra recording for the mascot.
- Keep the existing speech recognizer and extraction pipeline. Subscribe to its audio-level signal and existing listening state. The mascot must never start a parallel microphone capture.
- Keep the existing UI, transcript, review, and saving logic independent of the renderer.
- Render at 30–60 fps where supported. Reuse the model and material objects. Dispose scene resources and suspend rendering when unmounted/backgrounded. Respect reduced motion. If 3D isn't available, show a simple accessible listening indicator rather than fake 3D.
- Render on iOS and Android before claiming the integration is finished.

## Morph targets (order is part of the supplied GLB)

| Index | Name         | Function                                |
| ----: | ------------ | --------------------------------------- |
|     0 | FinLeftUp    | Negative-X fin lifts                    |
|     1 | FinLeftDown  | Negative-X fin lowers                   |
|     2 | FinRightUp   | Positive-X fin lifts                    |
|     3 | FinRightDown | Positive-X fin lowers                   |
|     4 | TailLeft     | Tail sways negative X                   |
|     5 | TailRight    | Tail sways positive X                   |
|     6 | Blink        | Eyes and highlights compress vertically |

The target names are in mesh.extras.targetNames; all seven are present in each primitive for compatibility. Use the actual imported morph-target handles by name or index. The included Swim_Preview glTF clip is for inspecting deformation, not for overriding live amplitude.

### Framework-independent animation pseudocode

```ts
// phase is persistent; dt is actual frame delta in seconds.
const voice = clamp(smoothedAmplitude, 0, 1);
phase += dt * (1.6 + 1.25 * voice);
const strength = 0.15 + 0.6 * voice;
const left = strength * Math.sin(phase);
const right = strength * Math.sin(phase - 0.13);
const tail = (0.08 + 0.3 * voice) * Math.sin(phase - 0.55);

setMorph('FinLeftUp', Math.max(0, left));
setMorph('FinLeftDown', Math.max(0, -left));
setMorph('FinRightUp', Math.max(0, right));
setMorph('FinRightDown', Math.max(0, -right));
setMorph('TailLeft', Math.max(0, -tail));
setMorph('TailRight', Math.max(0, tail));
setMorph('Blink', blinkEnvelope); // 0 to 1; short smooth close/reopen
setLocalY(baseY + 0.035 * Math.sin(phase * 0.5) + 0.025 * voice);
```

Apply a fast attack and slow release to the audio level. Use low baseline motion during silence. Set the ripple opacity/rate from the same amplitude. Start/stop animation with the existing session lifecycle; never use arbitrary simulated voice in production.

## Acceptance criteria

- Rendered mascot visibly has real curved volume, perspective, fin thickness, underside, natural lighting and a moving tail; no flat CSS/SVG imitation.
- In a debug build, manually set all seven morph weights separately and verify the intended deformation. Confirm that voice intensity drives the fins and ripples; no jitter at silence.
- Render and inspect both light and dark themes with the asset itself. Use actual screenshots and compare against original-reference.html and Blue_Manta_3D_Preview.png. Minor lighting differences between renderers are expected.
- Do not introduce duplicated microphone capture, distorted transcripts, duplicate expense saves, or regressions in the existing flow.
- Verify resource cleanup, reduced-motion accessibility, low-end device performance, and reliable fallback.
- Send actual changed files, tests and device screenshots, not another design-only response.

**Known asset limitation:** This is a procedural mesh exported from the earlier prototype (not a hand-sculpted studio character). It includes morph targets rather than a skeletal rig. The preview is an actual Blender render; native rendering, real microphone integration, and device performance still need validation in Waves.
