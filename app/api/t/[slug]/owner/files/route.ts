import { isOwner } from '@/lib/auth';
import { fileResponse, ownsKey, readFile } from '@/lib/files';
import { readTenant } from '@/lib/store';

export const dynamic = 'force-dynamic';

/** Owner opens a renter's uploaded document (?key=…). Only keys under this tenant's prefix. */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const key = new URL(req.url).searchParams.get('key') ?? '';
  const db = await readTenant(slug);
  if (!db || !(await isOwner(db.tenant))) return new Response('Owner login required', { status: 401 });
  if (!ownsKey(slug, key)) return new Response('Not found', { status: 404 });
  // Name and type come from the renter record that points at this key.
  const f = db.renters?.flatMap((r) => Object.values(r.docs)).find((d) => d.file?.key === key)?.file;
  if (!f) return new Response('Not found', { status: 404 });
  try {
    return fileResponse(await readFile(key), f.type, f.name, new URL(req.url).searchParams.has('download'));
  } catch {
    return new Response('Not found', { status: 404 });
  }
}
