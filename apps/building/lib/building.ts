import { Redis } from "@upstash/redis";
import { createClickUp } from "./clickup";
import { createBuilding, type Building } from "./service";
import { createMemoryStore, createRedisStore, type Store } from "./store";

// Kept on globalThis because Next.js may load this module once per route.
const shared = globalThis as typeof globalThis & { __buildingMemory?: Store };

const createStore = (): Store => {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (url && token) {
    return createRedisStore(new Redis({ url, token, automaticDeserialization: false }));
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("The building needs a Redis database (UPSTASH_REDIS_REST_URL and _TOKEN).");
  }
  return (shared.__buildingMemory ??= createMemoryStore());
};

/** Without a key, the boards say that ClickUp is not connected. */
const createTaskSource = () => {
  const token = process.env.CLICKUP_TOKEN?.trim();
  if (!token) return null;
  return {
    tasksOf: createClickUp({ token, teamId: process.env.CLICKUP_TEAM_ID?.trim() || undefined }),
    shared: process.env.CLICKUP_SHARED === "true",
  };
};

let building: Building | undefined;

export const getBuilding = (): Building =>
  (building ??= createBuilding({
    store: createStore(),
    adminEmail: process.env.ADMIN_EMAIL ?? "", taskSource: createTaskSource(),
  }));
