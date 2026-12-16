#!/bin/bash -eu
# Bundle each TypeScript fuzz target to one CommonJS file, then register it with
# Jazzer.js. No pnpm install: the fuzz dir is a tiny standalone npm project, so
# the repo's lockfile and workspace stay untouched.
FUZZ="$SRC/waves-fuzz"
cd "$FUZZ"
# The Dockerfile copies .clusterfuzzlite/package.json and package-lock.json here.
# `npm ci` installs exactly the lockfile, checking every package's integrity hash;
# the @noble versions match packages/core.
npm ci --ignore-scripts --no-audit --no-fund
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

