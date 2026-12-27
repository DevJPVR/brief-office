import type { Redis } from "@upstash/redis";

/** The few storage operations the building needs. Values are always strings. */
export type Store = {
  hgetall(key: string): Promise<Record<string, string>>;
  hmget(key: string, fields: string[]): Promise<(string | null)[]>;
  hset(key: string, fields: Record<string, string>): Promise<void>;
  hdel(key: string, fields: string[]): Promise<void>;
  /** Makes a whole hash disappear at a given moment. */
  expireAt(key: string, at: number): Promise<void>;
  del(keys: string[]): Promise<void>;
  /** Stores a value that expires. */
  put(key: string, value: string, ttlSeconds: number): Promise<void>;
  /** Reads and deletes in one step, so only one caller ever gets the value. */
  take(key: string): Promise<string | null>;
};

export const createMemoryStore = (now: () => number = Date.now): Store & { dump(): string } => {
  const hashes = new Map<string, Map<string, string>>();
  const values = new Map<string, { value: string; expiresAt: number }>();
  const expiry = new Map<string, number>();
  const purge = () => {
    for (const [key, at] of expiry) {
      if (at > now()) continue;
      hashes.delete(key);
      expiry.delete(key);
    }
  };
  const hash = (key: string) => {
    purge();
    if (!hashes.has(key)) hashes.set(key, new Map());
    return hashes.get(key)!;
  };
  return {
    hgetall: async (key) => Object.fromEntries(hash(key)),
    hmget: async (key, fields) => fields.map((field) => hash(key).get(field) ?? null),
    hset: async (key, fields) => {
      for (const [field, value] of Object.entries(fields)) hash(key).set(field, value);
    },
    hdel: async (key, fields) => fields.forEach((field) => hash(key).delete(field)),
    expireAt: async (key, at) => void expiry.set(key, at),
    del: async (keys) => keys.forEach((key) => hashes.delete(key)),
    put: async (key, value, ttlSeconds) => {
      values.set(key, { value, expiresAt: now() + ttlSeconds * 1000 });
    },
    take: async (key) => {
      const entry = values.get(key);
      values.delete(key);
      return entry && entry.expiresAt > now() ? entry.value : null;
    },
    dump: () => {
      purge();
      return JSON.stringify([[...hashes].map(([key, map]) => [key, ...map]), [...values]]);
    },
  };
};

/** Expects a client created with `automaticDeserialization: false`. */
export const createRedisStore = (redis: Redis): Store => ({
  hgetall: async (key) => {
    const result: unknown = await redis.hgetall(key);
    // Without automatic deserialization the client returns [field, value, ...].
    if (Array.isArray(result)) {
      const fields: Record<string, string> = {};
      for (let index = 0; index < result.length; index += 2) fields[result[index]] = result[index + 1];
      return fields;
    }
    return (result as Record<string, string> | null) ?? {};
  },
  hmget: async (key, fields) => {
    const result: unknown = await redis.hmget(key, ...fields);
    if (Array.isArray(result)) return result;
    return fields.map((field) => (result as Record<string, string> | null)?.[field] ?? null);
  },
  hset: async (key, fields) => void (await redis.hset(key, fields)),
  hdel: async (key, fields) => {
    if (fields.length > 0) await redis.hdel(key, ...fields);
  },
  expireAt: async (key, at) => void (await redis.expireat(key, Math.ceil(at / 1000))),
  del: async (keys) => {
    if (keys.length > 0) await redis.del(...keys);
  },
  put: async (key, value, ttlSeconds) => void (await redis.set(key, value, { ex: ttlSeconds })),
  take: (key) => redis.getdel<string>(key),
});
