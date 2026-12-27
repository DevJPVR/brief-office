// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const OWNER_KEY = "k".repeat(43);
const API = path.resolve("apps/building/app/api");
const HOST = "predio.example";

const load = async () => ({
  building: await import("../../apps/building/app/api/building/route"),
  owner: await import("../../apps/building/app/api/owner/route"),
  invites: await import("../../apps/building/app/api/invites/route"),
  join: await import("../../apps/building/app/api/join/route"),
  member: await import("../../apps/building/app/api/members/[id]/route"),
  connect: await import("../../apps/building/app/api/connect/route"),
  claim: await import("../../apps/building/app/api/connect/claim/route"),
  report: await import("../../apps/building/app/api/report/route"),
});
let api: Awaited<ReturnType<typeof load>>;

const request = (body?: unknown, headers: Record<string, string> = {}, method = "POST") =>
  new Request(`https://${HOST}/api`, {
    method,
    headers: { host: HOST, origin: `https://${HOST}`, "content-type": "application/json", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const cookieOf = (response: Response) => response.headers.get("set-cookie")!.split(";")[0];
const loginOwner = async () => cookieOf(await api.owner.POST(request({ key: OWNER_KEY, name: "Ana" })));

beforeEach(async () => {
  vi.resetModules();
  for (const name of ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_URL", "KV_REST_API_TOKEN"]) {
    vi.stubEnv(name, "");
  }
  vi.stubEnv("BUILDING_OWNER_KEY", OWNER_KEY);
  api = await load();
});
afterEach(() => vi.unstubAllEnvs());

describe("building routes", () => {
  it("exposes_only_the_designed_routes", () => {
    const routes = fs.readdirSync(API, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith("route.ts"));
    expect(routes.sort()).toEqual([
      "building/route.ts", "connect/claim/route.ts", "connect/route.ts", "invites/route.ts",
      "join/route.ts", "members/[id]/route.ts", "owner/route.ts", "report/route.ts",
    ]);
  });

  it("hides_the_building_without_a_session", async () => {
    expect((await api.building.GET(request(undefined, {}, "GET"))).status).toBe(401);
  });

  it("sets_a_protected_cookie", async () => {
    const response = await api.owner.POST(request({ key: OWNER_KEY, name: "Ana" }));
    const cookie = response.headers.get("set-cookie")!;
    for (const part of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/", "Max-Age=7776000"]) expect(cookie).toContain(part);
    const view = await api.building.GET(request(undefined, { cookie: cookie.split(";")[0] }, "GET"));
    expect(view.headers.get("cache-control")).toBe("no-store");
    expect(await view.json()).toMatchObject({ me: { isOwner: true }, floors: [{ name: "Ana" }] });
  });

  it("rejects_changes_from_other_sites", async () => {
    const cookie = await loginOwner();
    expect((await api.invites.POST(request({}, { cookie, origin: "https://evil.example" }))).status).toBe(403);
    const withoutOrigin = request({}, { cookie });
    withoutOrigin.headers.delete("origin");
    expect((await api.invites.POST(withoutOrigin)).status).toBe(403);
    expect((await api.invites.POST(request({}, { cookie }))).status).toBe(200);
  });

  it("runs_the_whole_flow", async () => {
    const cookie = await loginOwner();
    const { code } = await (await api.invites.POST(request({}, { cookie }))).json();
    const joined = await api.join.POST(request({ code, name: "Rita" }));
    const guest = cookieOf(joined);
    expect((await api.join.POST(request({ code, name: "Rita" }))).status).toBe(410);
    const connect = await (await api.connect.POST(request({}, { cookie: guest }))).json();
    const { token } = await (await api.claim.POST(request({ code: connect.code }))).json();
    const agents = [{ id: "a1b2c3d4", name: "Site", status: "working" }];
    // The connector is not a browser, so it sends no Origin.
    const send = request({ agents }, { authorization: `Bearer ${token}` });
    send.headers.delete("origin");
    expect((await api.report.POST(send)).status).toBe(200);
    const view = await (await api.building.GET(request(undefined, { cookie }, "GET"))).json();
    const rita = view.floors.find((floor: { name: string }) => floor.name === "Rita");
    expect(rita).toMatchObject({ online: true, agents });
    const removed = await api.member.DELETE(request(undefined, { cookie }, "DELETE"), {
      params: Promise.resolve({ id: rita.id }),
    });
    expect(removed.status).toBe(200);
    expect((await api.building.GET(request(undefined, { cookie: guest }, "GET"))).status).toBe(401);
  });

  it("limits_the_body_and_rejects_bad_json", async () => {
    expect((await api.join.POST(request({ code: "x".repeat(17_000) }))).status).toBe(413);
    const broken = new Request("https://x/api", {
      method: "POST", body: "{", headers: { host: HOST, origin: `https://${HOST}` },
    });
    expect((await api.join.POST(broken)).status).toBe(400);
  });

  it("does_not_fall_back_to_memory_in_production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.resetModules();
    api = await load();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await api.owner.POST(request({ key: OWNER_KEY, name: "Ana" }));
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("REDIS");
    log.mockRestore();
  });
});
