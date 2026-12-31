// Speech recognition on the phone, Android only. No public JS surface here: the
// app reaches the native module through `src/lib/voiceListen.ts`, which resolves
// it optionally, so a build without it keeps the phone's own recogniser.
// Autolinking discovers the module from expo-module.config.json; this file only
// marks the package as a module directory.
export {};
