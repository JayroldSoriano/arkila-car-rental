import { body, handle, type SlugCtx } from '@/lib/api';
import { requireOwner } from '@/lib/auth';
import { carFromInput } from '@/lib/carInput';
import { AppError, mutateTenant } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, ctx: SlugCtx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const b = await body(req);
    return mutateTenant(slug, async (db) => {
      await requireOwner(db.tenant);
      if (db.cars.length >= 200) throw new AppError(400, 'Fleet limit reached');
      const car = carFromInput(b, null);
      db.cars.push(car);
      return car;
    });
  });
}
