import { LRUCache } from "lru-cache";

// Use Record<string, unknown> as the value type to satisfy the {} constraint
type CacheValue = Record<string, unknown> | string | number | boolean;

// Agent metadata cache (5 minute TTL)
export const agentCache = new LRUCache<string, CacheValue>({
  max: 500,
  ttl: 5 * 60 * 1000,
  allowStale: true,
});

// Stats cache (60 second TTL)
export const statsCache = new LRUCache<string, CacheValue>({
  max: 100,
  ttl: 60 * 1000,
  allowStale: true,
});

// IPFS content cache (no TTL - CID content is immutable)
export const ipfsCache = new LRUCache<string, CacheValue>({
  max: 200,
});

export async function withCache<T>(
  cache: LRUCache<string, CacheValue>,
  key: string,
  fetcher: () => Promise<T>,
): Promise<T> {
  const cached = cache.get(key) as T | undefined;
  if (cached !== undefined) return cached;
  const result = await fetcher();
  cache.set(key, result as CacheValue);
  return result;
}
