import { fileResponse, readFile } from '@/lib/files';
import { currentRenter } from '@/lib/renter';
import { readTenant } from '@/lib/store';

export const dynamic = 'force-dynamic';

/** The renter opens a file they uploaded. */
export async function GET(_req: Request, ctx: { params: Promise<{ slug: string; reqId: string }> }) {
  const { slug, reqId } = await ctx.params;
  const db = await readTenant(slug);
  const r = db && (await currentRenter(db));
  const f = r?.docs[reqId]?.file;
  if (!f) return new Response('Not found', { status: 404 });
  try {
    return fileResponse(await readFile(f.key), f.type, f.name);
  } catch {
    return new Response('Not found', { status: 404 });
  }
}
