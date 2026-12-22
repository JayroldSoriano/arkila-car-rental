import { body, handle, type SlugIdCtx } from '@/lib/api';
import { requireOwner } from '@/lib/auth';
import { carFromInput } from '@/lib/carInput';
import { AppError, mutateTenant } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function PATCH(req: Request, ctx: SlugIdCtx) {
  return handle(async () => {
    const { slug, id } = await ctx.params;
    const b = await body(req);
    return mutateTenant(slug, async (db) => {
      await requireOwner(db.tenant);
      const i = db.cars.findIndex((c) => c.id === id);
      if (i < 0) throw new AppError(404, 'Car not found');
      db.cars[i] = carFromInput(b, db.cars[i]);
      return db.cars[i];
    });
  });
}
