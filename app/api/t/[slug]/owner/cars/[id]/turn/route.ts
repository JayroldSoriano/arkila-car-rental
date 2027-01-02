import { body, handle, type SlugIdCtx } from '@/lib/api';
import { requireOwner } from '@/lib/auth';
import { deleteFile, putFile, readFile } from '@/lib/files';
import { AppError, mutateTenant, requireTenant } from '@/lib/store';
import { FRAME_H, FRAME_W, MAX_PACK, MAX_PACKS, MAX_SHOTS, SHOTS, unpackFrames, type TurnInfo } from '@/lib/turn';
import { TURN_ID, turnKey } from '@/lib/turnFiles';
import type { Tenant } from '@/lib/types';

export const dynamic = 'force-dynamic';

/** Anyone can sign in to a demo portal, so its turnarounds stay on the visitor's own phone. */
function notDemo(t: Tenant) {
  if (t.isDemo) throw new AppError(400, 'In the demo, photos stay on your phone');
}

const removePacks = (slug: string, carId: string, t: Pick<TurnInfo, 'id' | 'packs'> | null | undefined) =>
  Promise.all(Array.from({ length: t?.packs ?? 0 }, (_, k) => deleteFile(turnKey(slug, carId, t!.id, k))));

/** One pack of photos. Nothing shows to renters until all of them are in and PUT has checked them. */
export async function POST(req: Request, ctx: SlugIdCtx) {
  return handle(async () => {
    const { slug, id: carId } = await ctx.params;
    const db = await requireTenant(slug);
    await requireOwner(db.tenant);
    notDemo(db.tenant);
    if (!db.cars.some((c) => c.id === carId)) throw new AppError(404, 'Car not found');
    const q = new URL(req.url).searchParams;
    const turnId = q.get('id') ?? '';
    const part = Number(q.get('part'));
    if (!TURN_ID.test(turnId) || !Number.isInteger(part) || part < 0 || part >= MAX_PACKS) throw new AppError(400, 'Bad request');
    if (Number(req.headers.get('content-length') ?? 0) > MAX_PACK) throw new AppError(413, 'Too large');
    const data = Buffer.from(await req.arrayBuffer());
    if (data.length > MAX_PACK) throw new AppError(413, 'Too large');
    if (!unpackFrames(data)) throw new AppError(400, 'These are not turnaround photos');
    await putFile(turnKey(slug, carId, turnId, part), data, 'application/octet-stream');
    return { ok: true };
  });
}

/** Puts an uploaded turnaround on the car, once every photo of it is there. */
export async function PUT(req: Request, ctx: SlugIdCtx) {
  return handle(async () => {
    const { slug, id: carId } = await ctx.params;
    const db = await requireTenant(slug);
    await requireOwner(db.tenant);
    notDemo(db.tenant);
    const b = await body(req);
    const turnId = String(b.id ?? '');
    const packs = Number(b.packs);
    if (!TURN_ID.test(turnId) || !Number.isInteger(packs) || packs < 1 || packs > MAX_PACKS) throw new AppError(400, 'Bad request');

    const seen = new Set<number>();
    let bytes = 0;
    for (let k = 0; k < packs; k++) {
      const data = await readFile(turnKey(slug, carId, turnId, k));
      bytes += data.length;
      for (const f of unpackFrames(data) ?? []) seen.add(f.index);
    }
    const frames = seen.size;
    if (frames < SHOTS || frames > MAX_SHOTS || Math.max(...seen) !== frames - 1) {
      throw new AppError(400, `A turnaround needs at least ${SHOTS} photos, all the way around`);
    }

    const turn: TurnInfo = { id: turnId, frames, width: FRAME_W, height: FRAME_H, packs, bytes, createdAt: new Date().toISOString() };
    let old: TurnInfo | null | undefined;
    await mutateTenant(slug, async (d) => {
      await requireOwner(d.tenant);
      const car = d.cars.find((c) => c.id === carId);
      if (!car) throw new AppError(404, 'Car not found');
      old = car.turn;
      car.turn = turn;
      return null;
    });
    if (old && old.id !== turnId) await removePacks(slug, carId, old);
    return turn;
  });
}

/** Takes the turnaround off the car and deletes its photos; or, with ?id=, an upload that didn't finish. */
export async function DELETE(req: Request, ctx: SlugIdCtx) {
  return handle(async () => {
    const { slug, id: carId } = await ctx.params;
    const db = await requireTenant(slug);
    await requireOwner(db.tenant);
    notDemo(db.tenant);
    const turnId = new URL(req.url).searchParams.get('id');
    if (turnId !== null) {
      const car = db.cars.find((c) => c.id === carId);
      if (!TURN_ID.test(turnId) || car?.turn?.id === turnId) throw new AppError(400, 'Bad request');
      await removePacks(slug, carId, { id: turnId, packs: MAX_PACKS });
      return { ok: true };
    }
    let old: TurnInfo | null | undefined;
    await mutateTenant(slug, async (d) => {
      await requireOwner(d.tenant);
      const car = d.cars.find((c) => c.id === carId);
      if (!car) throw new AppError(404, 'Car not found');
      old = car.turn;
      car.turn = null;
      return null;
    });
    await removePacks(slug, carId, old);
    return { ok: true };
  });
}
