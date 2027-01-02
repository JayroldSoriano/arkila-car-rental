/**
 * Keeps a turnaround on the owner's own phone: the photos of a walk that isn't finished (a call comes in, the
 * page reloads), and, for the demo, the finished result. Falls back to memory where the browser won't store.
 */

import type { Box } from './turn';
import type { Cover } from './turnClean';

export interface StoredShot {
  blob: Blob;
  roll: number;
  box: Box | null;
}
export interface Draft {
  mode: 'angle' | 'steps';
  taken: (number | null)[];
  closed: boolean;
  at: string;
}
export interface LocalTurn {
  packs: Uint8Array[];
  frames: number;
  at: string;
}
export interface Finished {
  frames: Blob[];
  covers: Cover[][];
}

const NAME = 'garahe-turnarounds';
const memory = new Map<string, unknown>();
let opening: Promise<IDBDatabase | null> | null = null;

function open() {
  opening ??= new Promise((ok) => {
    try {
      const r = indexedDB.open(NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
      r.onblocked = () => ok(null);
    } catch {
      ok(null);
    }
  });
  return opening;
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  const db = await open();
  if (!db) throw new Error('no storage');
  return new Promise((ok, no) => {
    const t = db.transaction('kv', mode);
    const r = fn(t.objectStore('kv'));
    t.oncomplete = () => ok(r.result);
    t.onerror = t.onabort = () => no(t.error ?? new Error('storage failed'));
  });
}

async function put(key: string, v: unknown) {
  try {
    await run('readwrite', (s) => s.put(v, key));
    memory.delete(key);
  } catch {
    memory.set(key, v);
  }
}
async function get<T>(key: string): Promise<T | null> {
  if (memory.has(key)) return memory.get(key) as T;
  try {
    return ((await run('readonly', (s) => s.get(key))) as T | undefined) ?? null;
  } catch {
    return null;
  }
}
async function clear(prefix: string) {
  for (const k of [...memory.keys()]) if (k.startsWith(prefix)) memory.delete(k);
  try {
    await run('readwrite', (s) => s.delete(IDBKeyRange.bound(prefix, prefix + '\uffff')));
  } catch {
    /* nothing stored */
  }
}

/** One car's corner of the store. */
export function turnStore(slug: string, carId: string) {
  const p = `${slug}/${carId}/`;
  const shotKey = (i: number) => `${p}shot/${String(i).padStart(3, '0')}`;
  return {
    draft: () => get<Draft>(`${p}draft`),
    saveDraft: (d: Draft) => put(`${p}draft`, d),
    shot: (i: number) => get<StoredShot>(shotKey(i)),
    saveShot: (i: number, s: StoredShot) => put(shotKey(i), s),
    /** Moves photos to new places in one go, after the lap has been closed. */
    async moveShots(moves: Map<number, number>) {
      const held = new Map<number, StoredShot>();
      for (const [from, to] of moves) {
        const s = await get<StoredShot>(shotKey(from));
        if (s) held.set(to, s);
      }
      await clear(`${p}shot/`);
      for (const [to, s] of held) await put(shotKey(to), s);
    },
    async clearDraft() {
      await clear(`${p}draft`);
      await clear(`${p}shot/`);
    },
    local: () => get<LocalTurn>(`${p}local`),
    saveLocal: (t: LocalTurn) => put(`${p}local`, t),
    clearLocal: () => clear(`${p}local`),
  };
}
export type TurnStore = ReturnType<typeof turnStore>;
