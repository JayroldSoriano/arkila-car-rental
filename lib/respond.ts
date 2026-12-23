import 'server-only';
import { NextResponse } from 'next/server';
import { AppError } from './store';

type Cookie = { name: string; value: string; options: Record<string, unknown> };

/** Like handle() in lib/api.ts, for routes that also set or clear a cookie. */
export async function withCookie(fn: () => Promise<{ data: unknown; cookie?: Cookie }>) {
  try {
    const { data, cookie } = await fn();
    const res = NextResponse.json(data ?? { ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    if (cookie) res.cookies.set(cookie.name, cookie.value, cookie.options);
    return res;
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: e.message, data: e.data }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 });
  }
}
