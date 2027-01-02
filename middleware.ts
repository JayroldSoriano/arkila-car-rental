import { NextResponse, type NextRequest } from 'next/server';

/**
 * Tenant routing.
 * - Path:       arkila-car-rental.vercel.app/<slug>       (works today)
 * - Subdomain:  <slug>.<ROOT_DOMAIN>, e.g. sakay-rentals.garahe.co   (set ROOT_DOMAIN + wildcard DNS)
 * - Own domain: book.sakayrentals.ph  (add the domain in Vercel + an entry in TENANT_DOMAINS JSON)
 * For subdomains and own domains the portal lives at "/", so we rewrite to /<slug>/... and
 * tell pages via x-portal-base that links should not carry the slug.
 */
const PASS = /^\/(api|_next|models|car-pics|car-finder|meshopt-ready\.js|favicon\.ico|robots\.txt)/;

function tenantForHost(host: string): string | null {
  try {
    const map = JSON.parse(process.env.TENANT_DOMAINS || '{}') as Record<string, string>;
    if (map[host]) return map[host];
  } catch {
    /* ignore bad config */
  }
  const root = (process.env.ROOT_DOMAIN || '').toLowerCase();
  if (root && host.endsWith('.' + root)) {
    const sub = host.slice(0, -(root.length + 1));
    if (sub && sub !== 'www' && sub !== 'app' && !sub.includes('.')) return sub;
  }
  return null;
}

export function middleware(req: NextRequest) {
  const headers = new Headers(req.headers);
  headers.delete('x-portal-base'); // only this middleware may set it
  const host = (req.headers.get('host') || '').toLowerCase().split(':')[0];
  const slug = tenantForHost(host);
  const path = req.nextUrl.pathname;

  if (!slug || PASS.test(path)) return NextResponse.next({ request: { headers } });

  // Tenant host: never expose the platform's own pages, only this tenant's portal.
  const url = req.nextUrl.clone();
  url.pathname = `/${slug}${path === '/' ? '' : path}`;
  headers.set('x-portal-base', '');
  return NextResponse.rewrite(url, { request: { headers } });
}

export const config = { matcher: ['/((?!_next/static|_next/image).*)'] };
