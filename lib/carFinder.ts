import type { Box } from './turn';

/**
 * Finds the car in a picture, on the phone itself: Google's EfficientDet-Lite0 run by MediaPipe (both Apache
 * 2.0). scripts/fetch-car-finder.mjs puts the files in public/car-finder at build time, and only the capture
 * page loads them (about 9 MB over the air). Without it the walk still works, with the owner judging the frame.
 */
export type CarFinder = (pic: HTMLCanvasElement, last: Box | null) => Box | null;

const DIR = '/car-finder/v1';

export async function loadCarFinder(): Promise<CarFinder> {
  const { ObjectDetector } = await import('@mediapipe/tasks-vision');
  const d = await ObjectDetector.createFromOptions(
    { wasmLoaderPath: `${DIR}/vision_wasm_internal.js`, wasmBinaryPath: `${DIR}/vision_wasm_internal.wasm` },
    {
      baseOptions: { modelAssetPath: `${DIR}/efficientdet_lite0.tflite`, delegate: 'CPU' },
      runningMode: 'IMAGE',
      scoreThreshold: 0.3,
      maxResults: 6,
      categoryAllowlist: ['car', 'truck', 'bus'],
    },
  );
  return (pic, last) => {
    let best: Box | null = null;
    let top = 0;
    for (const r of d.detect(pic).detections) {
      const b = r.boundingBox;
      if (!b) continue;
      const box = { x: b.originX / pic.width, y: b.originY / pic.height, w: b.width / pic.width, h: b.height / pic.height };
      if (box.w * box.h < 0.04) continue; // parked far behind
      // The car being photographed is big, near the middle, and where it was a moment ago.
      let s = box.w * box.h * (1.2 - Math.abs(box.x + box.w / 2 - 0.5));
      if (last) {
        const w = Math.min(box.x + box.w, last.x + last.w) - Math.max(box.x, last.x);
        const h = Math.min(box.y + box.h, last.y + last.h) - Math.max(box.y, last.y);
        if (w > 0 && h > 0) s *= 1 + (2 * w * h) / (box.w * box.h + last.w * last.h - w * h);
      }
      if (s > top) {
        top = s;
        best = box;
      }
    }
    return best;
  };
}
