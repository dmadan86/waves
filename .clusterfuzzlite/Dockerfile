# OSS-Fuzz JavaScript builder (Jazzer.js), pinned by digest (tag: v1).
# Root on purpose: the OSS-Fuzz builder writes to /out and /src as root and compile_javascript_fuzzer assumes it.
FROM gcr.io/oss-fuzz-base/base-builder-javascript@sha256:e44f1160d94382e27fc6c4be16c60cc86836e05f51a4e6428cdf8a4d53658322
COPY packages/core/src $SRC/waves/packages/core/src
COPY packages/core/fuzz $SRC/waves/packages/core/fuzz
COPY .clusterfuzzlite/build.sh $SRC/
# The fuzz tooling's manifest and lockfile; build.sh installs them with `npm ci`.
COPY .clusterfuzzlite/package.json .clusterfuzzlite/package-lock.json $SRC/waves-fuzz/
WORKDIR $SRC/waves
