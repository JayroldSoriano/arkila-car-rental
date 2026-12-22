import 'server-only';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';

const keyFrom = (purpose: string) =>
  createHash('sha256')
    .update(`${purpose}:${process.env.TOKEN_ENC_KEY || process.env.SESSION_SECRET || 'arkila-demo-secret'}`)
    .digest();

const b64 = (b: Buffer) => b.toString('base64url');
const unb64 = (s: string) => Buffer.from(s, 'base64url');

/** AES-256-GCM. Used for owners' Google refresh tokens at rest. */
export function encrypt(text: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', keyFrom('enc'), iv);
  const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return ['v1', b64(iv), b64(c.getAuthTag()), b64(enc)].join('.');
}

export function decrypt(blob: string): string {
  const [v, iv, tag, enc] = blob.split('.');
  if (v !== 'v1') throw new Error('Unknown token format');
  const d = createDecipheriv('aes-256-gcm', keyFrom('enc'), unb64(iv));
  d.setAuthTag(unb64(tag));
  return Buffer.concat([d.update(unb64(enc)), d.final()]).toString('utf8');
}

/** Small signed, expiring token (OAuth state, webhook channel token). */
export function sign(payload: Record<string, unknown>, ttlSeconds: number): string {
  const body = b64(Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + ttlSeconds * 1000 })));
  const mac = b64(createHmac('sha256', keyFrom('sign')).update(body).digest());
  return `${body}.${mac}`;
}

export function verify<T extends Record<string, unknown>>(token: string | null | undefined): T | null {
  if (!token) return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const want = createHmac('sha256', keyFrom('sign')).update(body).digest();
  const got = unb64(mac);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  const data = JSON.parse(unb64(body).toString('utf8')) as T & { exp: number };
  return data.exp > Date.now() ? data : null;
}
