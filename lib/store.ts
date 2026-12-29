import 'server-only';
import { BlobNotFoundError, BlobPreconditionFailedError, get, head, list, put } from '@vercel/blob';
import { promises as fs } from 'fs';
import type { TenantDb } from './types';
import { newDemoCars, seedDemoTenant } from './seed';
import { DEMO_SLUGS } from './tenant';

/**
 * Per-tenant document store. Each rental business is ONE private document
 * (tenants/<slug>.json), so a portal can only ever load its own fleet and bookings,
 * and one tenant's write traffic never queues behind another's.
 * - On Vercel: Vercel Blob, writes are compare-and-swap (ifMatch on the ETag read).
 *   A concurrent writer makes the write fail and the whole mutation, overlap check
 *   included, re-runs on fresh data.
 * - Locally without a token: JSON files guarded by an in-process lock.
 */

const hasBlob = () => !!process.env.BLOB_READ_WRITE_TOKEN;
const pathOf = (slug: string) => `tenants/${slug}.json`;
const LOCAL_DIR = '/tmp/arkila-tenants';

export class AppError extends Error {
  constructor(public status: number, message: string, public data?: unknown) {
    super(message);
  }
}

/* ---------- Blob backend ---------- */

async function readBlob(path: string): Promise<{ db: TenantDb; etag: string } | null> {
  // ETag from head() (the write API's own format). head() runs first, so the content
  // we read is never older than the ETag we write against.
  let etag: string;
  try {
    etag = (await head(path)).etag;
  } catch (e) {
    if (e instanceof BlobNotFoundError) return null;
    throw e;
  }
  const res = await get(path, { access: 'private', useCache: false });
  if (!res || res.statusCode !== 200) return null;
  return { db: JSON.parse(await new Response(res.stream).text()) as TenantDb, etag };
}

async function writeBlob(path: string, db: TenantDb, etag: string | null): Promise<void> {
  await put(path, JSON.stringify(db), {
    access: 'private',
    contentType: 'application/json',
    addRandomSuffix: false,
    allowOverwrite: etag !== null,
    ...(etag ? { ifMatch: etag } : {}),
  });
}

const isRace = (e: unknown) =>
  e instanceof BlobPreconditionFailedError || (e instanceof Error && /precondition|already exists|etag/i.test(e.message));

/* ---------- Local backend ---------- */

let localLock: Promise<unknown> = Promise.resolve();
const localFile = (slug: string) => `${LOCAL_DIR}/${slug}.json`;
async function readLocal(slug: string): Promise<TenantDb | null> {
  try {
    return JSON.parse(await fs.readFile(localFile(slug), 'utf8')) as TenantDb;
  } catch {
    return null;
  }
}
function withLocalLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = localLock.then(fn);
  localLock = run.catch(() => undefined);
  return run;
}
async function writeLocal(slug: string, db: TenantDb) {
  await fs.mkdir(LOCAL_DIR, { recursive: true });
  await fs.writeFile(localFile(slug), JSON.stringify(db));
}

/* ---------- Demo cars added later ---------- */

/** Adds the demo's newer sample cars to a document just read, and returns how each one started out. */
function addDemoCars(db: TenantDb): Map<string, string> {
  const added = newDemoCars(db);
  db.cars.push(...added);
  return new Map(added.map((c) => [c.id, JSON.stringify(c)]));
}

/**
 * The document to save. An added car is only saved once it matters: when it has a booking, so no booking
 * ever points at a car the document lacks, or when the owner edited it.
 */
function toSave(db: TenantDb, added: Map<string, string>): TenantDb {
  if (!added.size) return db;
  const booked = new Set(db.bookings.map((b) => b.carId));
  return { ...db, cars: db.cars.filter((c) => booked.has(c.id) || added.get(c.id) !== JSON.stringify(c)) };
}

/* ---------- Public API ---------- */

/** Create a tenant document. Fails with 409 if the address is taken (atomic). */
export async function createTenantDoc(db: TenantDb): Promise<void> {
  const slug = db.tenant.slug;
  if (!hasBlob()) {
    return withLocalLock(async () => {
      if (await readLocal(slug)) throw new AppError(409, 'That portal address is already taken');
      await writeLocal(slug, db);
    });
  }
  try {
    if (await readBlob(pathOf(slug))) throw new AppError(409, 'That portal address is already taken');
    await writeBlob(pathOf(slug), db, null); // allowOverwrite:false → atomic create
  } catch (e) {
    if (e instanceof AppError) throw e;
    if (isRace(e)) throw new AppError(409, 'That portal address is already taken');
    throw e;
  }
}

/** Load one tenant's data. Demo tenants are seeded on first use. */
export async function readTenant(slug: string): Promise<TenantDb | null> {
  const found = hasBlob() ? (await readBlob(pathOf(slug)))?.db ?? null : await readLocal(slug);
  if (found) {
    addDemoCars(found);
    return found;
  }
  if (!(DEMO_SLUGS as readonly string[]).includes(slug)) return null;
  const seeded = seedDemoTenant(slug)!;
  try {
    await createTenantDoc(seeded);
    return seeded;
  } catch (e) {
    if (e instanceof AppError && e.status === 409) return readTenant(slug); // seeded concurrently
    throw e;
  }
}

/** Run fn against the tenant's latest data and persist its changes atomically. */
export async function mutateTenant<T>(slug: string, fn: (db: TenantDb) => T | Promise<T>): Promise<T> {
  if (!hasBlob()) {
    if (!(await readTenant(slug))) throw new AppError(404, 'Portal not found');
    return withLocalLock(async () => {
      const db = (await readLocal(slug))!;
      const added = addDemoCars(db);
      const out = await fn(db);
      await writeLocal(slug, toSave(db, added));
      return out;
    });
  }

  if (!(await readTenant(slug))) throw new AppError(404, 'Portal not found'); // seeds demos
  for (let attempt = 0; attempt < 14; attempt++) {
    const current = await readBlob(pathOf(slug));
    if (!current) throw new AppError(404, 'Portal not found');
    const added = addDemoCars(current.db);
    const out = await fn(current.db); // may throw AppError (e.g. conflict) → nothing is written
    try {
      await writeBlob(pathOf(slug), toSave(current.db, added), current.etag);
      return out;
    } catch (e) {
      console.warn(`[store] ${slug} write attempt ${attempt + 1} failed:`, e instanceof Error ? e.message : e);
      if (!isRace(e)) throw e;
      // Full jitter so parallel writers spread out instead of colliding again.
      await new Promise((r) => setTimeout(r, Math.random() * Math.min(1500, 100 * 2 ** Math.min(attempt, 4))));
    }
  }
  throw new AppError(503, 'The calendar is busy right now. Please try again.');
}

/** Demo tenants only: restore sample fleet and bookings. */
export async function resetDemoTenant(slug: string): Promise<void> {
  const fresh = seedDemoTenant(slug);
  if (!fresh) throw new AppError(400, 'Only demo portals can be reset');
  await mutateTenant(slug, (db) => {
    db.version = fresh.version;
    db.cars = fresh.cars;
    db.bookings = fresh.bookings;
    db.tenant = { ...fresh.tenant, google: db.tenant.google ?? null }; // keep a Google connection across demo resets
    db.syncIssues = [];
  });
}

/** Every tenant's slug (for the background sync job). */
export async function listTenantSlugs(): Promise<string[]> {
  if (!hasBlob()) {
    try {
      return (await fs.readdir(LOCAL_DIR)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
    } catch {
      return [];
    }
  }
  const slugs: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: 'tenants/', cursor, limit: 1000 });
    slugs.push(...page.blobs.map((b) => b.pathname.replace(/^tenants\//, '').replace(/\.json$/, '')));
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return slugs;
}

/** Load or 404 — for pages and APIs that need an existing tenant. */
export async function requireTenant(slug: string): Promise<TenantDb> {
  const db = await readTenant(slug);
  if (!db) throw new AppError(404, 'Portal not found');
  return db;
}
