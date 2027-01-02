import { handle } from '@/lib/api';
import { readFile } from '@/lib/files';
import { AppError, requireTenant } from '@/lib/store';
import { turnKey } from '@/lib/turnFiles';

export const dynamic = 'force-dynamic';

/**
 * A pack of turnaround photos, for renters. Cached for a day at the edge and on the phone, so a busy car
 * costs the file store one read a day per region. A turnaround that was taken down stops being linked at
 * once; a copy already cached can live on for up to that day.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ slug: string; carId: string; id: string; part: string }> }) {
  const found: { file?: Buffer } = {};
  const failed = await handle(async () => {
    const { slug, carId, id, part } = await ctx.params;
    const db = await requireTenant(slug);
    const car = db.cars.find((c) => c.id === carId);
    const k = Number(part);
    if (!car?.active || car.turn?.id !== id || !Number.isInteger(k) || k < 0 || k >= car.turn.packs) throw new AppError(404, 'Not found');
    found.file = await readFile(turnKey(slug, carId, id, k));
  });
  if (!found.file) return failed;
  return new Response(new Uint8Array(found.file), {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Cache-Control': 'public, max-age=86400, s-maxage=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
