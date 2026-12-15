#!/bin/bash -eu
# Bundle each TypeScript fuzz target to one CommonJS file, then register it with
# Jazzer.js. No pnpm install: the fuzz dir is a tiny standalone npm project, so
# the repo's lockfile and workspace stay untouched.
FUZZ="$SRC/waves-fuzz"
mkdir -p "$FUZZ"
cd "$FUZZ"
npm init -y >/dev/null
# Pinned to the versions packages/core uses (@noble) plus the fuzz tooling.
npm install --ignore-scripts --no-audit --no-fund --save-exact \
  @jazzer.js/core@2.1.0 esbuild@0.28.2 \
  @noble/ciphers@2.4.0 @noble/curves@2.5.0 @noble/hashes@2.5.0
# Scripts stay off for everything else; Jazzer's native fuzzing addon is the one package that must build its binary.
npm rebuild @jazzer.js/fuzzer

names=()
for src in "$SRC"/waves/packages/core/fuzz/*.fuzz.ts; do
  name=$(basename "$src" .ts | tr '.' '_')
  # NODE_PATH lets esbuild find @noble for imports from packages/core/src.
  NODE_PATH="$FUZZ/node_modules" ./node_modules/.bin/esbuild "$src" \
    --bundle --platform=node --format=cjs --target=node20 --outfile="$FUZZ/$name.js"
  names+=("$name")
done

# compile_javascript_fuzzer copies the project dir to $OUT on its first call, so every bundle must exist by then.
for name in "${names[@]}"; do
  compile_javascript_fuzzer waves-fuzz "$name.js" --sync
done

# The base image leaves honggfuzz helper binaries under $OUT/src; ClusterFuzzLite would run them as targets.
rm -rf "$OUT/src"
find "$OUT" -name 'hfuzz-*' -exec rm -rf {} +
