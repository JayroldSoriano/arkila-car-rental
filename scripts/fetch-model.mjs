// Build step: download the CC BY 4.0 "CarConcept" sample model from Khronos and
// compress it for the web (WebP textures at 1024px + meshopt geometry: 11.8 MB -> ~2.2 MB).
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const OUT = 'public/models/car-concept.glb';
const SRC =
  'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/e124e8d8d7330a5372bc2b4d00d39a4a9d7997ea/Models/CarConcept/glTF-Binary/CarConcept.glb';

if (existsSync(OUT)) {
  console.log('[model] already present, skipping');
} else {
  try {
    mkdirSync('public/models', { recursive: true });
    const res = await fetch(SRC);
    if (!res.ok) throw new Error(`download failed: ${res.status}`);
    const raw = join(tmpdir(), 'CarConcept.glb');
    writeFileSync(raw, Buffer.from(await res.arrayBuffer()));
    // --join/--instance/--flatten off: merging meshes drops the per-part paint-variant mappings.
    execSync(`npx gltf-transform optimize "${raw}" "${OUT}" --texture-compress webp --texture-size 1024 --compress meshopt --join false --instance false --flatten false`, {
      stdio: 'inherit',
    });
    console.log('[model] ready');
  } catch (e) {
    // Non-fatal: the site still works; car pages fall back to the illustration tab.
    console.warn('[model] could not prepare 3D model:', e.message);
  }
}
