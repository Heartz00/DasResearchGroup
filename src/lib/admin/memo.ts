import 'server-only';
import { createHash } from 'node:crypto';

/*
 * Short-lived, per-server-instance memory for content-service reads, so that
 * moving between admin screens does not repeat the same slow round trips.
 * WordPress still checks credentials and permissions on every write, and any
 * write made through this server clears the memory immediately.
 */
type Entry = { expires: number; value: Promise<unknown> };
const store = new Map<string, Entry>();
const limit = 200;

export function memoKey(...parts: (string | number)[]) {
  return createHash('sha256').update(parts.join('\u0000')).digest('base64url');
}

export function remember<T>(
  key: string,
  ttlMs: number,
  load: () => Promise<T>,
): Promise<T> {
  const now = Date.now();
  const hit = store.get(key);
  if (hit && hit.expires > now) return hit.value as Promise<T>;
  const value = load();
  store.set(key, { expires: now + ttlMs, value });
  // Never keep a failed request; the next screen should try again.
  value.catch(() => {
    if (store.get(key)?.value === value) store.delete(key);
  });
  if (store.size > limit) {
    for (const [k, entry] of store)
      if (entry.expires <= now || store.size > limit) store.delete(k);
  }
  return value;
}

export function forget(prefix?: string) {
  if (!prefix) return store.clear();
  for (const key of store.keys()) if (key.startsWith(prefix)) store.delete(key);
}
