// @vitest-environment node
import { Redis } from "@upstash/redis";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBuilding } from "../../apps/building/lib/service";
import { createRedisStore } from "../../apps/building/lib/store";

// Answers like the Upstash REST API: plain Redis replies inside { result }.
const createServer = () => {
  const hashes = new Map<string, Map<string, string>>();
  const values = new Map<string, string>();
  const expiries: Array<[string, number]> = [];
  const hash = (key: string) => hashes.get(key) ?? hashes.set(key, new Map()).get(key)!;
  const run = ([command, key, ...args]: string[]): unknown => {
    switch (command.toLowerCase()) {
      case "hgetall": return [...hash(key)].flat();
      case "hmget": return args.map((field) => hash(key).get(field) ?? null);
      case "hset":
        for (let index = 0; index < args.length; index += 2) hash(key).set(args[index], args[index + 1]);
        return args.length / 2;
      case "hdel": return args.filter((field) => hash(key).delete(field)).length;
      case "del": return [key, ...args].filter((name) => hashes.delete(name)).length;
      case "expireat": expiries.push([key, Number(args[0])]); return 1;
      case "set": values.set(key, args[0]); return "OK";
      case "getdel": { const value = values.get(key) ?? null; values.delete(key); return value; }
      default: throw new Error(`Unexpected command ${command}`);
    }
  };
  const encode = (value: unknown): unknown =>
    Array.isArray(value) ? value.map(encode)
      : typeof value === "string" && value !== "OK" ? Buffer.from(value).toString("base64") : value;
  const fetch = async (_url: string, init: { body: string; headers: Record<string, string> }) => {
    const base64 = new Headers(init.headers).get("upstash-encoding") === "base64";
    const body = JSON.parse(init.body);
    const reply = (command: unknown[]) => {
      const result = run(command.map(String));
      return { result: base64 ? encode(result) : result };
    };
    return Response.json(Array.isArray(body[0]) ? body.map(reply) : reply(body));
  };
  return { fetch, expiries, hashes };
};

let server: ReturnType<typeof createServer>;
beforeEach(() => {
  server = createServer();
  vi.stubGlobal("fetch", server.fetch);
});
afterEach(() => vi.unstubAllGlobals());

describe("building on Redis", () => {
  it("runs_login_connection_report_history_and_removal", async () => {
    let time = Date.parse("2026-01-01T10:00:00Z");
    const redis = new Redis({ url: "https://redis.example", token: "x", automaticDeserialization: false });
    const building = createBuilding({ store: createRedisStore(redis), adminEmail: "ana@x.example", now: () => time });
    const session = await building.login({ email: "ana@x.example", name: "Ana João", subject: "1" });
    const code = await building.createConnectCode(session);
    const device = await building.claimConnectCode(code);
    await expect(building.claimConnectCode(code)).rejects.toMatchObject({ status: 410 });
    // A name that looks like a number must stay text.
    await building.report(device, { agents: [{ id: "a1b2c3d4", name: "123", status: "working" }] });
    time += 60_000;
    await building.report(device, { agents: [] });
    expect(await building.view(session)).toMatchObject({ me: { isAdmin: true }, floors: [{ name: "Ana João", online: true }] });
    expect(await building.history(session, 7)).toEqual([
      { name: "123", since: time - 60_000, until: time, ongoing: false },
    ]);
    expect(server.expiries).toEqual([[expect.stringMatching(/^history:/), Date.parse("2026-04-01") / 1000]]);
    await building.removeMember(session, (await building.view(session)).me.id);
    expect([...server.hashes].filter(([, fields]) => fields.size > 0)).toEqual([]);
  });
});
