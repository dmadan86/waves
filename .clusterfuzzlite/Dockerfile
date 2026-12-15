# OSS-Fuzz JavaScript builder (Jazzer.js), pinned by digest (tag: v1).
FROM gcr.io/oss-fuzz-base/base-builder-javascript@sha256:e44f1160d94382e27fc6c4be16c60cc86836e05f51a4e6428cdf8a4d53658322
COPY . $SRC/waves
COPY .clusterfuzzlite/build.sh $SRC/
WORKDIR $SRC/waves
