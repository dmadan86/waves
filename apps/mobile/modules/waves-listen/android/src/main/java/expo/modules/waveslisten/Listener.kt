package expo.modules.waveslisten

/** The native half (`native/jni.c`). Text crosses as UTF-8 bytes. */
internal object Listener {
  /** False when this phone has no matching library (32-bit, x86). */
  val available: Boolean by lazy {
    try {
      System.loadLibrary("waveslisten")
      true
    } catch (_: Throwable) {
      false
    }
  }

  /** A handle, or 0 when a file is missing, damaged or of another version. */
  external fun load(pack: ByteArray, vad: ByteArray): Long

  external fun start(engine: Long, lang: ByteArray, hints: ByteArray): Boolean

  external fun push(engine: Long, pcm: ShortArray): ByteArray?

  external fun finish(engine: Long): ByteArray?

  external fun free(engine: Long)
}
