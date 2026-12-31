#!/usr/bin/env bash
# Rebuild android/src/main/jniLibs/arm64-v8a/libwaveslisten.so from source.
#
# The library is committed so that nobody needs Rust to build the app. Run this
# only after changing this folder or moving the TinyASR commit in Cargo.toml.
#
# Needs: rustup toolchain 1.97.1 with the aarch64-linux-android target, and
# ANDROID_NDK_HOME pointing at NDK 27.1.12297006.
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_NDK_HOME:?set ANDROID_NDK_HOME to the NDK folder}"
bin=$(echo "$ANDROID_NDK_HOME"/toolchains/llvm/prebuilt/*/bin)
out=../android/src/main/jniLibs/arm64-v8a
target=aarch64-linux-android
# No build machine paths in the binary. Rust on Windows writes them its own way.
native_path() { if command -v cygpath >/dev/null; then cygpath -w "$1"; else echo "$1"; fi; }
home=$(native_path "${CARGO_HOME:-$HOME/.cargo}")
here=$(native_path "$(pwd)")
export CARGO_ENCODED_RUSTFLAGS="--remap-path-prefix=$home=cargo"$'\x1f'"--remap-path-prefix=$here=."

cargo +1.97.1 build --release --locked --target "$target"
mkdir -p "$out"
"$bin/clang" --target=${target}24 -O2 -fPIC -shared -s -o "$out/libwaveslisten.so" jni.c \
  "target/$target/release/libwaves_listen.a" \
  -Wl,--gc-sections -Wl,--version-script=exports.map -Wl,-soname,libwaveslisten.so \
  -Wl,-z,max-page-size=16384 -Wl,--build-id=none -lm -ldl
ls -l "$out/libwaveslisten.so"
# grep says 1 for "not found"; anything else, a crash included, stops here.
for path in "$home" "$here" "$(basename "$HOME")"; do
  found=0
  LC_ALL=C grep -aqF -e "$path" "$out/libwaveslisten.so" || found=$?
  if [ "$found" != 1 ]; then
    echo "The library contains paths of this computer, or could not be checked." >&2
    exit 1
  fi
done
