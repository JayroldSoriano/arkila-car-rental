import { NextResponse } from 'next/server';
import type { SlugCtx } from '@/lib/api';
import { cookieName } from '@/lib/auth';

export async function POST(_req: Request, ctx: SlugCtx) {
  const { slug } = await ctx.params;
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(cookieName(slug));
  return res;
}
