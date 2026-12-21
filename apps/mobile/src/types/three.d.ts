// three ships no types and @types/three is not a dependency; the renderer code (lib/voice/mantaRunner,
// components/companion/Manta3D) is written against a small injected surface and tested with fakes.
declare module 'three';
declare module 'three/examples/jsm/loaders/GLTFLoader';
