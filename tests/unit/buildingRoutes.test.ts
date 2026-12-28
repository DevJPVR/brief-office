// @vitest-environment node
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const API = path.resolve("apps/building/app/api");
const HOST = "predio.example";
const ORIGIN = `https://${HOST}`;

const load = async () => ({
  building: await import("../../apps/building/app/api/building/route"),
  login: await import("../../apps/building/app/api/login/route"),
  callback: await import("../../apps/building/app/api/login/callback/route"),
  logout: await import("../../apps/building/app/api/logout/route"),
  history: await import("../../apps/building/app/api/history/route"),
  member: await import("../../apps/building/app/api/members/[id]/route"),
  access: await import("../../apps/building/app/api/members/[id]/access/route"),
  agents: await import("../../apps/building/app/api/agents/route"),
  connect: await import("../../apps/building/app/api/connect/route"),
  claim: await import("../../apps/building/app/api/connect/claim/route"),
  report: await import("../../apps/building/app/api/report/route"),
  presence: await import("../../apps/building/app/api/presence/route"),
  help: await import("../../apps/building/app/api/help/route"),
  layout: await import("../../apps/building/app/api/layout/route"),
  floorLayout: await import("../../apps/building/app/api/layout/[id]/route"),
  tasks: await import("../../apps/building/app/api/tasks/[id]/route"),
  tips: await import("../../apps/building/app/api/tips/route"),
  tip: await import("../../apps/building/app/api/tips/[id]/route"),
  week: await import("../../apps/building/app/api/week/route"),
  offer: await import("../../apps/building/app/api/help/[id]/route"),
});
let api: Awaited<ReturnType<typeof load>>;
let tokenRequests: URLSearchParams[];

const request = (body?: unknown, headers: Record<string, string> = {}, method = "POST", url = "/api") =>
  new Request(`${ORIGIN}${url}`, {
    method,
    headers: { host: HOST, origin: ORIGIN, "content-type": "application/json", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const get = (cookie = "", url = "/api") => request(undefined, { cookie }, "GET", url);
const cookieNamed = (response: Response, name: string) =>
  response.headers.getSetCookie().find((value) => value.startsWith(`${name}=`))?.split(";")[0] ?? "";

const signIn = async (claims: Record<string, unknown> = {}, tamper: (callback: URL) => void = () => {}) => {
  const started = await api.login.GET();
  const google = new URL(started.headers.get("location")!);
  vi.stubGlobal("fetch", async (url: string, init: { body: URLSearchParams }) => {
    expect(url).toBe("https://oauth2.googleapis.com/token");
    tokenRequests.push(init.body);
    const payload = {
      iss: "https://accounts.google.com", aud: "client", sub: "1", nonce: google.searchParams.get("nonce"),
      exp: Date.now() / 1000 + 60, email: "ana@empresa.example", email_verified: true, hd: "empresa.example",
      name: "Ana", ...claims,
    };
    return Response.json({ id_token: `x.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.x` });
  });
  const back = new URL(`${ORIGIN}/api/login/callback?code=abc&state=${google.searchParams.get("state")}`);
  tamper(back);
  const response = await api.callback.GET(
    new Request(back, { headers: { host: HOST, cookie: cookieNamed(started, "building_login") } }),
  );
  return { google, response, session: cookieNamed(response, "building_session") };
};

beforeEach(async () => {
  vi.resetModules();
  tokenRequests = [];
  for (const name of [
    "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_URL", "KV_REST_API_TOKEN",
    "BUILDING_FAKE_GOOGLE_URL", "VERCEL_PROJECT_PRODUCTION_URL",
  ]) vi.stubEnv(name, undefined);
  vi.stubEnv("BUILDING_URL", ORIGIN);
  vi.stubEnv("ALLOWED_EMAIL_DOMAIN", "empresa.example");
  vi.stubEnv("ADMIN_EMAIL", "ana@empresa.example");
  vi.stubEnv("GOOGLE_CLIENT_ID", "client");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret");
  delete (globalThis as { __buildingMemory?: unknown }).__buildingMemory;
  api = await load();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("building login", () => {
  it("signs_in_with_pkce_state_and_a_protected_cookie", async () => {
    const { google, response, session } = await signIn();
    expect(google.origin + google.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(google.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/api/login/callback`);
    const challenge = createHash("sha256").update(tokenRequests[0].get("code_verifier")!).digest("base64url");
    expect(google.searchParams.get("code_challenge")).toBe(challenge);
    expect(response.headers.get("location")).toBe(`${ORIGIN}/`);
    const cookie = response.headers.getSetCookie().find((value) => value.startsWith("building_session="))!;
    for (const part of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/", "Max-Age=604800"]) expect(cookie).toContain(part);
    const view = await api.building.GET(get(session));
    expect(view.headers.get("cache-control")).toBe("no-store");
    expect(await view.json()).toMatchObject({ me: { isAdmin: true }, floors: [{ name: "Ana" }] });
  });

  it.each([
    ["another organization", { hd: "outra.example", email: "ana@outra.example" }],
    ["a personal account using the address", { hd: undefined }],
    ["an unverified email", { email_verified: false }],
    ["a lookalike domain", { email: "ana@falsaempresa.example" }],
    ["a subdomain", { hd: "x.empresa.example", email: "ana@x.empresa.example" }],
  ])("refuses_%s", async (_label, claims) => {
    const { response, session } = await signIn(claims);
    expect(response.headers.get("location")).toBe(`${ORIGIN}/?erro=dominio`);
    expect(session).toBe("");
  });

  it.each([
    ["wrong audience", { aud: "other" }],
    ["wrong issuer", { iss: "https://evil.example" }],
    ["wrong nonce", { nonce: "other" }],
    ["expired token", { exp: 1 }],
    ["missing account id", { sub: undefined }],
  ])("refuses_a_token_with_%s", async (_label, claims) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { response, session } = await signIn(claims);
    expect(response.headers.get("location")).toBe(`${ORIGIN}/?erro=falhou`);
    expect(session).toBe("");
  });

  it("refuses_a_login_started_elsewhere", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { response } = await signIn({}, (back) => back.searchParams.set("state", "other"));
    expect(response.headers.get("location")).toBe(`${ORIGIN}/?erro=falhou`);
    expect(tokenRequests).toEqual([]);
  });

  it("ignores_the_test_login_in_production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BUILDING_FAKE_GOOGLE_URL", "http://localhost:3199");
    expect((await api.login.GET()).headers.get("location")).toMatch(/^https:\/\/accounts\.google\.com\//);
  });

  it("does_not_fall_back_to_memory_in_production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await api.building.GET(get());
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("REDIS");
    expect(log).toHaveBeenCalled();
  });
});

describe("building routes", () => {
  it("exposes_only_the_designed_routes", () => {
    const routes = fs
      .readdirSync(API, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith("route.ts"));
    expect(routes.sort()).toEqual([
      "agents/route.ts", "building/route.ts", "connect/claim/route.ts", "connect/route.ts", "help/[id]/route.ts",
      "help/route.ts", "history/route.ts",
      "layout/[id]/route.ts", "layout/route.ts", "login/callback/route.ts", "login/route.ts", "logout/route.ts", "members/[id]/access/route.ts",
      "members/[id]/route.ts", "presence/route.ts", "report/route.ts", "tasks/[id]/route.ts", "tips/[id]/route.ts",
      "tips/route.ts", "week/route.ts",
    ]);
  });

  it("hides_everything_without_a_session", async () => {
    expect((await api.building.GET(get())).status).toBe(401);
    expect((await api.history.GET(get())).status).toBe(401);
    expect((await api.week.GET(get())).status).toBe(401);
    expect((await api.tips.GET(get())).status).toBe(401);
    expect((await api.tasks.GET(get(), { params: Promise.resolve({ id: "x" }) })).status).toBe(401);
    expect((await api.floorLayout.GET(get(), { params: Promise.resolve({ id: "x" }) })).status).toBe(401);
    expect((await api.connect.POST(request({}))).status).toBe(401);
    expect((await api.agents.POST(request({ project: "Site", hidden: true }))).status).toBe(401);
  });

  it("team_routes_need_a_session_and_the_same_site", async () => {
    const { session: cookie } = await signIn();
    const params = { params: Promise.resolve({ id: "x" }) };
    const calls = [
      (sent: Request) => api.presence.POST(sent),
      (sent: Request) => api.help.POST(sent),
      (sent: Request) => api.week.POST(sent),
      (sent: Request) => api.layout.POST(sent),
      (sent: Request) => api.tips.POST(sent),
      (sent: Request) => api.tip.POST(sent, params),
      (sent: Request) => api.offer.POST(sent, params),
    ];
    for (const call of calls) {
      expect((await call(request({}))).status).toBe(401);
      expect((await call(request({}, { cookie, origin: "https://evil.example" }))).status).toBe(403);
      expect((await call(request({}, { cookie }))).status).toBe(400);
    }
  });

  it("rejects_changes_from_other_sites", async () => {
    const { session: cookie } = await signIn();
    expect((await api.connect.POST(request({}, { cookie, origin: "https://evil.example" }))).status).toBe(403);
    expect((await api.agents.POST(request({}, { cookie, origin: "https://evil.example" }))).status).toBe(403);
    const withoutOrigin = request({}, { cookie });
    withoutOrigin.headers.delete("origin");
    expect((await api.connect.POST(withoutOrigin)).status).toBe(403);
    expect((await api.connect.POST(request({}, { cookie }))).status).toBe(200);
  });

  it("runs_the_whole_flow", async () => {
    const { session: admin } = await signIn();
    const { session: rita } = await signIn({ email: "rita@empresa.example", name: "Rita", sub: "2" });
    const { code } = await (await api.connect.POST(request({}, { cookie: rita }))).json();
    const { token } = await (await api.claim.POST(request({ code }))).json();
    // The connector is not a browser, so it sends no Origin.
    const send = request(
      { agents: [{ id: "a1b2c3d4", name: "Site", status: "working" }] },
      { authorization: `Bearer ${token}` },
    );
    send.headers.delete("origin");
    expect((await api.report.POST(send)).status).toBe(200);
    expect(await (await api.history.GET(get(rita, "/api/history?days=7"))).json()).toMatchObject({
      periods: [{ name: "Site", ongoing: true }],
    });
    expect(await (await api.history.GET(get(admin, "/api/history?days=7"))).json()).toEqual({ periods: [] });
    expect((await api.agents.POST(request({ project: "Site", name: "Loja" }, { cookie: rita }))).status).toBe(200);
    const { me, floors } = await (await api.building.GET(get(rita))).json();
    expect(floors[1].agents).toMatchObject([{ name: "Loja" }]);
    const params = { params: Promise.resolve({ id: me.id }) };
    expect((await api.member.DELETE(request(undefined, { cookie: admin }, "DELETE"), params)).status).toBe(200);
    expect((await api.building.GET(get(rita))).status).toBe(401);
    const refused = await signIn({ email: "rita@empresa.example", sub: "2" });
    expect(refused.response.headers.get("location")).toBe(`${ORIGIN}/?erro=retirado`);
    expect((await api.access.POST(request({}, { cookie: admin }), params)).status).toBe(200);
    expect((await signIn({ email: "rita@empresa.example", sub: "2" })).session).not.toBe("");
    const out = await api.logout.POST(request({}, { cookie: admin }));
    expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
    expect((await api.building.GET(get(admin))).status).toBe(401);
  });

  it("limits_the_body_and_rejects_bad_json", async () => {
    expect((await api.claim.POST(request({ code: "x".repeat(17_000) }))).status).toBe(413);
    const broken = new Request(`${ORIGIN}/api`, { method: "POST", body: "{", headers: { host: HOST } });
    expect((await api.claim.POST(broken)).status).toBe(400);
  });
});
