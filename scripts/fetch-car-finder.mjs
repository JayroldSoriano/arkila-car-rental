// Puts the car finder used by the photo turnaround page in public/car-finder/v1 at build time:
// MediaPipe's WebAssembly runtime (from node_modules) and Google's EfficientDet-Lite0 model. Both are Apache 2.0.
// If the model can't be downloaded the build goes on: the capture page works without it, with fewer hints.
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const OUT = 'public/car-finder/v1';
const WASM = 'node_modules/@mediapipe/tasks-vision/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite';
const SHA256 = '0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb';

const sha = (b) => createHash('sha256').update(b).digest('hex');

await mkdir(OUT, { recursive: true });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) await copyFile(`${WASM}/${f}`, `${OUT}/${f}`);

const file = `${OUT}/efficientdet_lite0.tflite`;
const have = await readFile(file).catch(() => null);
if (!have || sha(have) !== SHA256) {
  try {
    const r = await fetch(MODEL, { signal: AbortSignal.timeout(60_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const buf = Buffer.from(await r.arrayBuffer());
    if (sha(buf) !== SHA256) throw new Error('checksum does not match');
    await writeFile(file, buf);
    console.log(`[car-finder] ready (${(buf.length / 1e6).toFixed(1)} MB model)`);
  } catch (e) {
    console.warn('[car-finder] model not fetched, the capture page will work without it:', e.message);
  }
}
