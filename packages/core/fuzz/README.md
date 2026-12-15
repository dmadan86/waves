# Fuzz targets

Jazzer.js targets run by ClusterFuzzLite (`.github/workflows/cflite_*.yml`).
Each exports `fuzz(data: Buffer)`. They parse untrusted input and fail only on a
crash, a hang or a broken invariant; expected validation errors are caught.

To try one locally: `npx esbuild packages/core/fuzz/sms.fuzz.ts --bundle
--platform=node --format=cjs --outfile=/tmp/sms.js && npx @jazzer.js/core /tmp/sms.js --sync`.
