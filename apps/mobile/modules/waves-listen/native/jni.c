/* JNI side of the listener: strings and samples in, UTF-8 bytes out. Also pins
 * the worker thread to the phone's fastest cores, which TinyASR's threads
 * inherit; mixing in the slow ones makes each step wait for them. */
#define _GNU_SOURCE
#include <jni.h>
#include <sched.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

typedef struct Engine Engine;
Engine *waves_listen_load(const char *pack, const char *vad, uint32_t threads);
int waves_listen_start(Engine *engine, const char *lang, const char *hints);
const char *waves_listen_push(Engine *engine, const int16_t *pcm, size_t n);
const char *waves_listen_finish(Engine *engine);
void waves_listen_free(Engine *engine);

#define JNI(name) Java_expo_modules_waveslisten_Listener_##name

/* Returns how many fast cores there are, 0 when the phone does not say. */
static int pin_to_fast_cores(void) {
  int capacity[CPU_SETSIZE], n = 0, max = 0, fast = 0;
  for (; n < CPU_SETSIZE; n++) {
    char path[64];
    snprintf(path, sizeof path, "/sys/devices/system/cpu/cpu%d/cpu_capacity", n);
    FILE *f = fopen(path, "r");
    if (f == NULL) break;
    if (fscanf(f, "%d", &capacity[n]) != 1) capacity[n] = 0;
    fclose(f);
    if (capacity[n] > max) max = capacity[n];
  }
  cpu_set_t set;
  CPU_ZERO(&set);
  for (int i = 0; i < n; i++) {
    if (max > 0 && capacity[i] * 10 >= max * 9) {
      CPU_SET(i, &set);
      fast++;
    }
  }
  if (fast > 0) sched_setaffinity(0, sizeof set, &set);
  return fast;
}

/* Strings cross as UTF-8 bytes: JNI's own strings are not standard UTF-8. */
static int copy_bytes(JNIEnv *env, jbyteArray from, char *to, size_t size) {
  jsize n = from == NULL ? 0 : (*env)->GetArrayLength(env, from);
  if ((size_t)n >= size) return 0;
  if (n > 0) (*env)->GetByteArrayRegion(env, from, 0, n, (jbyte *)to);
  to[n] = 0;
  return 1;
}

static jbyteArray as_bytes(JNIEnv *env, const char *text) {
  if (text == NULL) return NULL;
  jsize n = (jsize)strlen(text);
  jbyteArray out = (*env)->NewByteArray(env, n);
  if (out != NULL) (*env)->SetByteArrayRegion(env, out, 0, n, (const jbyte *)text);
  return out;
}

JNIEXPORT jlong JNICALL JNI(load)(JNIEnv *env, jobject self, jbyteArray pack, jbyteArray vad) {
  char pack_path[1024], vad_path[1024];
  if (!copy_bytes(env, pack, pack_path, sizeof pack_path)) return 0;
  if (!copy_bytes(env, vad, vad_path, sizeof vad_path)) return 0;
  int fast = pin_to_fast_cores();
  return (jlong)(intptr_t)waves_listen_load(pack_path, vad_path, fast >= 2 ? 2 : 1);
}

JNIEXPORT jboolean JNICALL JNI(start)(JNIEnv *env, jobject self, jlong engine, jbyteArray lang,
                                      jbyteArray hints) {
  char lang_code[32], hint_lines[4096];
  if (!copy_bytes(env, lang, lang_code, sizeof lang_code)) return JNI_FALSE;
  /* Too many hints: listen without them rather than not at all. */
  if (!copy_bytes(env, hints, hint_lines, sizeof hint_lines)) hint_lines[0] = 0;
  return waves_listen_start((Engine *)(intptr_t)engine, lang_code, hint_lines) == 1;
}

JNIEXPORT jbyteArray JNICALL JNI(push)(JNIEnv *env, jobject self, jlong engine, jshortArray pcm) {
  jsize n = (*env)->GetArrayLength(env, pcm);
  jshort *samples = (*env)->GetShortArrayElements(env, pcm, NULL);
  if (samples == NULL) return NULL;
  const char *text = waves_listen_push((Engine *)(intptr_t)engine, samples, (size_t)n);
  jbyteArray out = as_bytes(env, text);
  (*env)->ReleaseShortArrayElements(env, pcm, samples, JNI_ABORT);
  return out;
}

JNIEXPORT jbyteArray JNICALL JNI(finish)(JNIEnv *env, jobject self, jlong engine) {
  return as_bytes(env, waves_listen_finish((Engine *)(intptr_t)engine));
}

JNIEXPORT void JNICALL JNI(free)(JNIEnv *env, jobject self, jlong engine) {
  waves_listen_free((Engine *)(intptr_t)engine);
}
