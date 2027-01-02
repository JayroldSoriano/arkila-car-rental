import type { PublicTenant, Tenant } from './types';

/** Paths the app itself uses; no tenant may claim them as a portal address. */
export const RESERVED_SLUGS = new Set([
  'api', 'admin', 'app', 'dashboard', 'signup', 'login', 'logout', 'r', 't', 'models', 'car-finder', 'static', 'public',
  'www', 'mail', 'help', 'support', 'docs', 'blog', 'pricing', 'about', 'terms', 'privacy', 'favicon.ico',
  'robots.txt', 'sitemap.xml', 'meshopt-ready.js', '_next', 'arkila', 'garahe',
]);

export const DEMO_SLUGS = ['sakay-rentals', 'bayani-rentals'] as const;

export function normalizeSlug(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function slugProblem(slug: string): string | null {
  if (slug.length < 3) return 'Use at least 3 letters or numbers';
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return 'Use lowercase letters, numbers and single dashes';
  if (RESERVED_SLUGS.has(slug)) return 'That address is reserved';
  return null;
}

export function toPublic(t: Tenant): PublicTenant {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { pinSalt, pinHash, google, ...rest } = t;
  return rest;
}
