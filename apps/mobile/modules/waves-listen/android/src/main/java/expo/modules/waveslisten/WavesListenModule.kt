package expo.modules.waveslisten

import android.app.ActivityManager
import android.content.Context
import android.net.Uri
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FilterInputStream
import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.zip.GZIPInputStream

/**
 * Listens on the phone with a downloaded language pack.
 *
 * Every call to the engine runs on one worker thread, in the order it was made:
 * the engine is not thread-safe, and its own helper threads take the cores that
 * thread is pinned to. Nothing here throws into JS: a failure is `false` or null,
 * and the caller falls back to the phone's own recogniser.
 */
class WavesListenModule : Module() {
  private val worker: ExecutorService =
    Executors.newSingleThreadExecutor { task -> Thread(task, "waves-listen") }

  // Unpacking takes seconds and must not hold up a sentence.
  private val files: ExecutorService =
    Executors.newSingleThreadExecutor { task -> Thread(task, "waves-listen-files") }

  // Worker thread only.
  private var engine = 0L
  private var loaded = ""

  override fun definition() = ModuleDefinition {
    Name("WavesListen")

    Function("isSupported") {
      val activity =
        appContext.reactContext?.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
      // A pack takes tens of megabytes of memory while it listens.
      activity?.isLowRamDevice == false && Listener.available
    }

    /** Check a downloaded file against its hash and unpack it. The download is deleted either way. */
    AsyncFunction("unpack") { from: String, to: String, sha256: String, promise: Promise ->
      files.execute { promise.resolve(unpack(path(from), path(to), sha256)) }
    }

    /** Load a pack, or keep the one already loaded. */
    AsyncFunction("load") { pack: String, vad: String, promise: Promise ->
      run(promise, false) {
        val file = path(pack)
        if (engine != 0L && loaded == file.path) return@run true
        unload()
        engine = Listener.load(file.path.toByteArray(), path(vad).path.toByteArray())
        loaded = if (engine != 0L) file.path else ""
        engine != 0L
      }
    }

    /** Begin a sentence. `hints` are names to expect. */
    AsyncFunction("start") { lang: String, hints: List<String>, promise: Promise ->
      run(promise, false) {
        engine != 0L &&
          Listener.start(engine, lang.toByteArray(), hints.joinToString("\n").toByteArray())
      }
    }

    /** Hear more 16 kHz mono 16-bit samples; the text so far, or null when no sentence is open. */
    AsyncFunction("push") { pcm: ByteArray, promise: Promise ->
      run(promise, null) {
        if (engine == 0L) return@run null
        val samples = ShortArray(pcm.size / 2)
        ByteBuffer.wrap(pcm).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(samples)
        Listener.push(engine, samples)?.toString(Charsets.UTF_8)
      }
    }

    /** End the sentence; its final text, or null when none was open. */
    AsyncFunction("finish") { promise: Promise ->
      run(promise, null) {
        if (engine == 0L) null else Listener.finish(engine)?.toString(Charsets.UTF_8)
      }
    }

    /** Give the pack's memory back. */
    AsyncFunction("unload") { promise: Promise ->
      run(promise, true) {
        unload()
        true
      }
    }

    OnDestroy {
      worker.execute { unload() }
      worker.shutdown()
      files.shutdown()
    }
  }

  private fun unload() {
    if (engine != 0L) Listener.free(engine)
    engine = 0L
    loaded = ""
  }

  private fun <T> run(promise: Promise, otherwise: T, work: () -> T) {
    worker.execute {
      val result =
        try {
          work()
        } catch (_: Throwable) {
          otherwise
        }
      promise.resolve(result)
    }
  }

  private fun path(uri: String): File =
    if (uri.startsWith("file:")) File(requireNotNull(Uri.parse(uri).path)) else File(uri)

  private fun unpack(from: File, to: File, sha256: String): Boolean {
    val part = File("${to.path}.part")
    return try {
      val digest = MessageDigest.getInstance("SHA-256")
      to.parentFile?.mkdirs()
      Digesting(from.inputStream().buffered(), digest).use { raw ->
        GZIPInputStream(raw, BUFFER).use { packed ->
          part.outputStream().use { packed.copyTo(it, BUFFER) }
          // Whatever the unzip left unread still counts towards the hash.
          val rest = ByteArray(BUFFER)
          while (raw.read(rest) >= 0) Unit
        }
      }
      val seen = digest.digest().joinToString("") { "%02x".format(it) }
      // Only a whole, checked file ever has the final name.
      seen == sha256 && part.renameTo(to)
    } catch (_: Throwable) {
      false
    } finally {
      part.delete()
      from.delete()
    }
  }

  private class Digesting(source: InputStream, private val digest: MessageDigest) :
    FilterInputStream(source) {
    override fun read(): Int {
      val byte = super.read()
      if (byte >= 0) digest.update(byte.toByte())
      return byte
    }

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
      val count = super.read(buffer, offset, length)
      if (count > 0) digest.update(buffer, offset, count)
      return count
    }
  }

  private companion object {
    const val BUFFER = 64 * 1024
  }
}
