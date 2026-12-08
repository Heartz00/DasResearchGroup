import 'server-only';
import { createHash } from 'node:crypto';
import { after } from 'next/server';

/*
 * Per-server-instance memory for content-service reads. WordPress answers
 * each request in roughly 0.5–1.2 s, so admin screens show what was read
 * recently and refresh it in the background ("stale while revalidate").
 * WordPress still checks credentials and permissions on every request it
 * receives, saves always read fresh data, and any write clears the memory.
 */
type Entry = {
  fetched: number;
  value: Promise<unknown>;
  ok: boolean;
  refreshing?: boolean;
};
export type Freshness = { fresh: number; stale: number };
const store = new Map<string, Entry>();
const limit = 300;
let generation = 0;

export function memoKey(...parts: (string | number)[]) {
  return createHash('sha256').update(parts.join('\u0000')).digest('base64url');
}

function keepAlive(work: Promise<unknown>) {
  try {
    // On the host, keep the function running until the refresh completes.
    after(() => work.catch(() => undefined));
  } catch {
    /* Outside a request (tests, scripts) the refresh simply runs. */
  }
}

function load<T>(key: string, read: () => Promise<T>) {
  const value = read();
  const entry: Entry = { fetched: Date.now(), value, ok: false };
  store.set(key, entry);
  value.then(
    () => {
      entry.ok = true;
    },
    () => {
      // Never keep a failed request; the next screen should try again.
      if (store.get(key) === entry) store.delete(key);
    },
  );
  if (store.size > limit) {
    const oldest = [...store.entries()].sort(
      (a, b) => a[1].fetched - b[1].fetched,
    );
    for (const [k] of oldest.slice(0, store.size - limit)) store.delete(k);
  }
  return value;
}

export function remember<T>(
  key: string,
  { fresh, stale }: Freshness,
  read: () => Promise<T>,
): Promise<T> {
  // The local test backend is reset between tests; always read it directly.
  if (
    process.env.NODE_ENV !== 'production' &&
    process.env.ADMIN_ALLOW_LOCAL_TEST_SERVER === 'true'
  )
    return read();
  const hit = store.get(key);
  const age = hit ? Date.now() - hit.fetched : Infinity;
  if (hit && age < fresh) return hit.value as Promise<T>;
  if (hit?.ok && age < stale) {
    if (!hit.refreshing) {
      hit.refreshing = true;
      const started = generation;
      const next = read();
      next.then(
        () => {
          // Ignore a refresh that began before content was changed here.
          if (started === generation && store.get(key) === hit)
            store.set(key, { fetched: Date.now(), value: next, ok: true });
        },
        () => {
          if (store.get(key) === hit) store.delete(key);
        },
      );
      keepAlive(next);
    }
    return hit.value as Promise<T>;
  }
  return load(key, read);
}

/** Clears remembered reads whose key starts with prefix (all when omitted). */
export function forget(prefix = '') {
  generation++;
  for (const key of store.keys()) if (key.startsWith(prefix)) store.delete(key);
}
