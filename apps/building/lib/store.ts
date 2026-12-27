import type { Redis } from "@upstash/redis";

/** The few storage operations the building needs. Values are always strings. */
export type Store = {
  hgetall(key: string): Promise<Record<string, string>>;
  hget(key: string, field: string): Promise<string | null>;
  hset(key: string, fields: Record<string, string>): Promise<void>;
  hdel(key: string, fields: string[]): Promise<void>;
  /** Stores a value that expires. */
  put(key: string, value: string, ttlSeconds: number): Promise<void>;
  peek(key: string): Promise<string | null>;
  /** Reads and deletes in one step, so only one caller ever gets the value. */
  take(key: string): Promise<string | null>;
};

export const createMemoryStore = (now: () => number = Date.now): Store & { dump(): string } => {
  const hashes = new Map<string, Map<string, string>>();
  const values = new Map<string, { value: string; expiresAt: number }>();
  const hash = (key: string) => {
    if (!hashes.has(key)) hashes.set(key, new Map());
    return hashes.get(key)!;
  };
  const peek = (key: string) => {
    const entry = values.get(key);
    return entry && entry.expiresAt > now() ? entry.value : null;
  };
  return {
    hgetall: async (key) => Object.fromEntries(hash(key)),
    hget: async (key, field) => hash(key).get(field) ?? null,
    hset: async (key, fields) => {
      for (const [field, value] of Object.entries(fields)) hash(key).set(field, value);
    },
    hdel: async (key, fields) => fields.forEach((field) => hash(key).delete(field)),
    put: async (key, value, ttlSeconds) => {
      values.set(key, { value, expiresAt: now() + ttlSeconds * 1000 });
    },
    peek: async (key) => peek(key),
    take: async (key) => {
      const value = peek(key);
      values.delete(key);
      return value;
    },
    dump: () => JSON.stringify([[...hashes].map(([key, map]) => [key, ...map]), [...values]]),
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
  hget: (key, field) => redis.hget<string>(key, field),
  hset: async (key, fields) => void (await redis.hset(key, fields)),
  hdel: async (key, fields) => {
    if (fields.length > 0) await redis.hdel(key, ...fields);
  },
  put: async (key, value, ttlSeconds) => void (await redis.set(key, value, { ex: ttlSeconds })),
  peek: (key) => redis.get<string>(key),
  take: (key) => redis.getdel<string>(key),
});
