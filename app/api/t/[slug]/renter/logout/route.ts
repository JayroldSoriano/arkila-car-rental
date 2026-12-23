import type { SlugCtx } from '@/lib/api';
import { renterCookieOptions } from '@/lib/renter';
import { withCookie } from '@/lib/respond';

export const dynamic = 'force-dynamic';

export async function POST(_req: Request, ctx: SlugCtx) {
  return withCookie(async () => {
    const { slug } = await ctx.params;
    const { name, ...options } = renterCookieOptions(slug);
    return { data: { ok: true }, cookie: { name, value: '', options: { ...options, maxAge: 0 } } };
  });
}
