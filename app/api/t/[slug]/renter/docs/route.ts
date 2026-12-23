import { handle, type SlugCtx } from '@/lib/api';
import { deleteFile, MAX_UPLOAD_BYTES, newKey, putFile, sniffType } from '@/lib/files';
import { currentRenter, toPublicRenter } from '@/lib/renter';
import { AppError, mutateTenant, requireTenant } from '@/lib/store';
import type { RenterDoc } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * Save one requirement to the renter's account: a file (multipart "file") or a value ("value").
 * Replaces what was there; the replaced file is deleted after the save.
 */
export async function POST(req: Request, ctx: SlugCtx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const db = await requireTenant(slug);
    const r = await currentRenter(db);
    if (!r) throw new AppError(401, 'Log in first');
    const form = await req.formData().catch(() => null);
    if (!form) throw new AppError(400, 'Nothing was sent');
    const reqId = String(form.get('req') ?? '');
    const rq = db.tenant.requirements?.find((x) => x.id === reqId);
    if (!rq) throw new AppError(404, 'This requirement no longer exists. Refresh the page.');

    const now = new Date().toISOString();
    let doc: RenterDoc;
    let newFileKey: string | null = null;
    if (rq.kind === 'file') {
      const file = form.get('file');
      if (!(file instanceof File) || file.size === 0) throw new AppError(400, 'Choose a file');
      if (file.size > MAX_UPLOAD_BYTES) throw new AppError(413, 'That file is over 4 MB. Take a photo instead, or upload a smaller PDF.');
      const buf = Buffer.from(await file.arrayBuffer());
      const kind = sniffType(buf);
      if (!kind) throw new AppError(415, 'Upload a photo (JPG, PNG, WebP) or a PDF');
      newFileKey = newKey(slug, r.id, kind.ext);
      await putFile(newFileKey, buf, kind.type);
      doc = { file: { key: newFileKey, name: (file.name || `${rq.title}.${kind.ext}`).slice(0, 120), type: kind.type, size: buf.length }, updatedAt: now };
    } else {
      const value = String(form.get('value') ?? '').trim().slice(0, 300);
      if (!value) throw new AppError(400, 'This can’t be empty');
      if (rq.kind === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new AppError(400, 'Enter a valid date');
      doc = { value, updatedAt: now };
    }

    let replaced: string | undefined;
    try {
      const renter = await mutateTenant(slug, (fresh) => {
        const x = fresh.renters?.find((y) => y.id === r.id);
        if (!x) throw new AppError(401, 'Log in first');
        replaced = x.docs[rq.id]?.file?.key;
        x.docs[rq.id] = doc;
        return x;
      });
      if (replaced && replaced !== newFileKey) await deleteFile(replaced);
      return { renter: toPublicRenter(renter) };
    } catch (e) {
      await deleteFile(newFileKey);
      throw e;
    }
  });
}

/** Remove one saved requirement (?req=<id>). */
export async function DELETE(req: Request, ctx: SlugCtx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const r = await currentRenter(await requireTenant(slug));
    if (!r) throw new AppError(401, 'Log in first');
    const reqId = new URL(req.url).searchParams.get('req') ?? '';
    let key: string | undefined;
    const renter = await mutateTenant(slug, (db) => {
      const x = db.renters?.find((y) => y.id === r.id);
      if (!x) throw new AppError(401, 'Log in first');
      key = x.docs[reqId]?.file?.key;
      delete x.docs[reqId];
      return x;
    });
    await deleteFile(key);
    return { renter: toPublicRenter(renter) };
  });
}
