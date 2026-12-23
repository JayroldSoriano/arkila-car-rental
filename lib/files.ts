import 'server-only';
import { BlobNotFoundError, del, get, put } from '@vercel/blob';
import { randomBytes } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { AppError } from './store';

/**
 * Private files: renters' uploaded documents and signed agreements.
 * - On Vercel: private Vercel Blob files under renter-files/<slug>/… (not under tenants/, which
 *   listTenantSlugs reads as one document per business).
 * - Locally without a token: files under /tmp/arkila-tenants/files/.
 * Keys always start with the tenant's prefix, so one business can never open another's files.
 */

const hasBlob = () => !!process.env.BLOB_READ_WRITE_TOKEN;
const LOCAL_DIR = '/tmp/arkila-tenants/files';

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // under Vercel's 4.5 MB request limit

const prefix = (slug: string) => `renter-files/${slug}/`;
export const ownsKey = (slug: string, key: string) => key.startsWith(prefix(slug)) && !key.includes('..');

/** New key for a tenant's file, e.g. renter-files/sakay-rentals/rn_ab12/k3j9x…-license.jpg */
export function newKey(slug: string, folder: string, ext: string): string {
  const safe = (s: string) => s.replace(/[^a-z0-9_-]/gi, '').slice(0, 40);
  return `${prefix(slug)}${safe(folder)}/${randomBytes(12).toString('hex')}.${safe(ext) || 'bin'}`;
}

const localPath = (key: string) => path.join(LOCAL_DIR, key);

export async function putFile(key: string, data: Buffer | string, contentType: string): Promise<void> {
  if (!hasBlob()) {
    await fs.mkdir(path.dirname(localPath(key)), { recursive: true });
    await fs.writeFile(localPath(key), data);
    return;
  }
  await put(key, data, { access: 'private', contentType, addRandomSuffix: false, allowOverwrite: false });
}

export async function readFile(key: string): Promise<Buffer> {
  if (!hasBlob()) {
    try {
      return await fs.readFile(localPath(key));
    } catch {
      throw new AppError(404, 'File not found');
    }
  }
  try {
    const res = await get(key, { access: 'private', useCache: false });
    if (!res || res.statusCode !== 200) throw new AppError(404, 'File not found');
    return Buffer.from(await new Response(res.stream).arrayBuffer());
  } catch (e) {
    if (e instanceof BlobNotFoundError) throw new AppError(404, 'File not found');
    throw e;
  }
}

/** Best effort: a file left behind is harmless (private, unreachable without its key). */
export async function deleteFile(key: string | undefined | null): Promise<void> {
  if (!key) return;
  try {
    if (!hasBlob()) await fs.rm(localPath(key), { force: true });
    else await del(key);
  } catch (e) {
    console.warn('[files] delete failed', key, e instanceof Error ? e.message : e);
  }
}

/** Uploads accepted as documents, checked by their first bytes rather than the name the browser sends. */
export function sniffType(buf: Buffer): { type: string; ext: string } | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { type: 'image/jpeg', ext: 'jpg' };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { type: 'image/png', ext: 'png' };
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { type: 'image/webp', ext: 'webp' };
  if (buf.toString('ascii', 0, 5) === '%PDF-') return { type: 'application/pdf', ext: 'pdf' };
  return null;
}

/** Sends a private file to its owner or renter. Never cached by shared caches. */
export function fileResponse(buf: Buffer, type: string, name: string, download = false): Response {
  const safe = name.replace(/[^\w.\- ]/g, '_').slice(0, 80) || 'file';
  return new Response(new Uint8Array(buf), {
    headers: {
      'Content-Type': type,
      'Content-Length': String(buf.length),
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${safe}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      // Images get a locked-down page; Chrome's PDF viewer won't open under a sandbox policy.
      ...(type.startsWith('image/') ? { 'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox" } : {}),
    },
  });
}
