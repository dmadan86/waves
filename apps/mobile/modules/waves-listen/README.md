# waves-listen

Hears Tamil, Hindi and Arabic on the phone, with no connection, from a language
pack the person chose to download.

- `native/`: a small Rust wrapper over [TinyASR](https://github.com/dkaraush/tinyasr)
  (Apache-2.0) and its JNI side. TinyASR is pinned to one commit.
- `android/src/main/jniLibs/arm64-v8a/libwaveslisten.so`: the built library, about
  1 MB. It is committed so that building the app needs no Rust. Rebuild it with
  `native/build-android.sh`.
- `android/src/main/java`: the Expo module. Every call runs on one worker thread.

64-bit ARM Android only. On anything else `isSupported()` is false and the app
uses the phone's own recogniser, as before. iOS is not built yet.

The packs are not in the app. `src/lib/voicePacksPure.ts` lists them with their
size and SHA-256; a file that does not match is deleted, never loaded.
