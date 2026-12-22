import 'server-only';
import { NextResponse } from 'next/server';
import { AppError } from './store';

export type SlugCtx = { params: Promise<{ slug: string }> };
export type SlugIdCtx = { params: Promise<{ slug: string; id: string }> };

export async function handle(fn: () => Promise<unknown>) {
  try {
    const data = await fn();
    return NextResponse.json(data ?? { ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    if (e instanceof AppError) {
      return NextResponse.json({ error: e.message, data: e.data }, { status: e.status });
    }
    console.error(e);
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 });
  }
}

export function str(v: unknown, max = 200): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

export function isIso(v: unknown): v is string {
  return typeof v === 'string' && !Number.isNaN(Date.parse(v)) && /T\d\d:\d\d/.test(v);
}

export async function body(req: Request): Promise<Record<string, unknown>> {
  return (await req.json().catch(() => ({}))) as Record<string, unknown>;
}
