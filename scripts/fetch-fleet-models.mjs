// Downloads the make-and-model car files for the fleet showcase at build time.
// They live in the public repo JayroldSoriano/garahe-models (credits and licences in its README),
// pinned to one commit and checked by SHA-1, then written to public/models/fleet/v3/.
import { createHash } from 'node:crypto';
import { mkdir, writeFile, stat } from 'node:fs/promises';
import { dropAbove } from './drop-loose-parts.mjs';

const COMMIT = '3801125ab94e331f57135f6a1dccdefee41946ad';
const BASE = `https://raw.githubusercontent.com/JayroldSoriano/garahe-models/${COMMIT}/v3`;
const OUT = 'public/models/fleet/v3';
const FILES = {
  'camry.glb': 'dfbad9b71b51f71d1f0a8a1c785b996bd346254b',
  'civic.glb': 'aa9b3273c648ce3a672039335c5ab368507e35c4',
  'corolla.glb': '966764e6d376a5a3edca98e58569c51219641224',
  'fortuner.glb': '53096a782a44821642ab3fde076cfaff46fb752c',
  'hilux.glb': '871881ac46b86573ea060d4a092471f53d73f635',
  'innova.glb': '3e10f8758274e4f076b23105f3da0a8020b6c1cb',
  'mirage.glb': 'd73a864033823b253a73494354d69a25630a0df6',
  'navara.glb': '3d53aeac3b4450a25b9285eb3b5f134c0ebc1eec',
  'outlander.glb': 'c2b820d8711b7ff58baac357c58fb2d37dbd64b3',
  'terra.glb': '35f82ee1e6628e40a59bae219e7e98f6998042e8',
};

// Written under another name, so a browser that kept the file as downloaded fetches the fixed one.
const FIXES = {
  // Specks floating almost a metre above the roof. They made the viewer frame the car low and small.
  'corolla.glb': { as: 'corolla-clean.glb', fix: (buf) => dropAbove(buf, 1.6) },
};

await mkdir(OUT, { recursive: true });
for (const [name, sha1] of Object.entries(FILES)) {
  const dest = `${OUT}/${FIXES[name]?.as ?? name}`;
  try { if ((await stat(dest)).size > 0) { console.log('fleet model present', name); continue; } } catch {}
  let buf;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(`${BASE}/${name}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      buf = Buffer.from(await res.arrayBuffer());
      break;
    } catch (e) {
      if (attempt === 3) throw new Error(`fleet model ${name} failed: ${e.message}`);
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
  const got = createHash('sha1').update(buf).digest('hex');
  if (got !== sha1) throw new Error(`fleet model ${name} checksum mismatch`);
  if (FIXES[name]) buf = await FIXES[name].fix(buf);
  await writeFile(dest, buf);
  console.log('fleet model', name, (buf.length / 1e6).toFixed(2), 'MB');
}
