import { after, NextResponse } from 'next/server';
import { verify } from '@/lib/crypto';
import { pullChanges } from '@/lib/gsync';
import { readTenant } from '@/lib/store';

export const dynamic = 'force-dynamic';

/**
 * Google calls this when the owner's Garahe calendar changes. The body is empty; the headers say which
 * channel fired. We verify our signed channel token, answer 200 at once, then pull the changes.
 */
export async function POST(req: Request) {
  const token = verify<{ slug: string; ch: string }>(req.headers.get('x-goog-channel-token'));
  const channelId = req.headers.get('x-goog-channel-id');
  const state = req.headers.get('x-goog-resource-state');
  if (!token || token.ch !== channelId) return new NextResponse(null, { status: 204 }); // not ours / stale: ignore quietly
  if (state === 'sync') return new NextResponse(null, { status: 200 }); // handshake sent when the channel opens

  const db = await readTenant(token.slug);
  if (!db?.tenant.google || db.tenant.google.channel?.id !== channelId) return new NextResponse(null, { status: 200 });
  after(() => pullChanges(token.slug).then(() => undefined).catch((e) => console.error('[gcal webhook]', e)));
  return new NextResponse(null, { status: 200 });
}
