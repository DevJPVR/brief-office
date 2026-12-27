// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createBuilding, type Building } from "../../apps/building/lib/service";
import { createMemoryStore } from "../../apps/building/lib/store";

const OWNER_KEY = "k".repeat(43);
const HOUR = 3_600_000;
let time: number;
let store: ReturnType<typeof createMemoryStore>;
let building: Building;
let owner: string;

beforeEach(async () => {
  time = Date.parse("2026-01-01T00:00:00Z");
  store = createMemoryStore(() => time);
  building = createBuilding({ store, ownerKey: OWNER_KEY, now: () => time });
  owner = await building.ownerLogin(OWNER_KEY, "Ana");
});

const invite = () => building.createInvite(owner);
const joinAs = async (name: string) => building.join(await invite(), name);
const connect = async (session: string) =>
  building.claimConnectCode(await building.createConnectCode(session));
const agent = (id = "a1b2c3d4", extra = {}) => ({ id, name: "Site", status: "working", ...extra });
const floor = async (session: string, name: string) =>
  (await building.view(session)).floors.find((entry) => entry.name === name);

describe("building access", () => {
  it("rejects_a_wrong_or_weak_owner_key", async () => {
    await expect(building.ownerLogin("x".repeat(43), "Eva")).rejects.toMatchObject({ status: 401 });
    const weak = createBuilding({ store, ownerKey: "short", now: () => time });
    await expect(weak.ownerLogin("short", "Eva")).rejects.toMatchObject({ status: 500 });
  });

  it("uses_an_invite_once_even_with_simultaneous_requests", async () => {
    const code = await invite();
    const results = await Promise.allSettled([building.join(code, "Rita"), building.join(code, "Rita")]);
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((await building.view(owner)).floors).toHaveLength(2);
  });

  it("expires_invites_after_24_hours", async () => {
    const code = await invite();
    time += 24 * HOUR;
    await expect(building.join(code, "Rita")).rejects.toMatchObject({ status: 410 });
  });

  it("returns_the_same_member_with_a_return_link", async () => {
    const rita = await joinAs("Rita");
    const { me } = await building.view(rita);
    const again = await building.join(await building.createInvite(owner, me.id));
    expect((await building.view(again)).me.id).toBe(me.id);
    expect((await building.view(owner)).floors).toHaveLength(2);
  });

  it("only_lets_the_owner_invite_and_remove_others", async () => {
    const rita = await joinAs("Rita");
    const rui = await joinAs("Rui");
    const ritaId = (await building.view(rita)).me.id;
    await expect(building.createInvite(rita)).rejects.toMatchObject({ status: 403 });
    await expect(building.removeMember(rui, ritaId)).rejects.toMatchObject({ status: 403 });
    await expect(building.removeMember(owner, "owner")).rejects.toMatchObject({ status: 400 });
  });

  it("removal_revokes_session_device_report_and_pending_codes", async () => {
    const rita = await joinAs("Rita");
    const { me } = await building.view(rita);
    const device = await connect(rita);
    await building.report(device, { agents: [agent()] });
    const pendingCode = await building.createConnectCode(rita);
    const pendingReturn = await building.createInvite(owner, me.id);
    await building.removeMember(rita, me.id);
    await expect(building.view(rita)).rejects.toMatchObject({ status: 401 });
    await expect(building.report(device, { agents: [] })).rejects.toMatchObject({ status: 401 });
    await expect(building.claimConnectCode(pendingCode)).rejects.toMatchObject({ status: 410 });
    await expect(building.join(pendingReturn)).rejects.toMatchObject({ status: 410 });
    expect(Object.keys(await store.hgetall("building")).join()).not.toContain(me.id);
  });

  it("expires_sessions_after_90_days", async () => {
    time += 90 * 24 * HOUR;
    await expect(building.view(owner)).rejects.toMatchObject({ status: 401 });
  });

  it("limits_members_without_spending_the_invite", async () => {
    const code = await invite();
    for (let index = 1; index < 12; index += 1) await joinAs(`P${index}`);
    await expect(building.join(code, "Extra")).rejects.toMatchObject({ status: 409 });
    const { floors } = await building.view(owner);
    await building.removeMember(owner, floors[1].id);
    await expect(building.join(code, "Extra")).resolves.toBeTypeOf("string");
  });

  it.each(["", "   ", "\u0000\u200b", "x".repeat(41), undefined])(
    "rejects_the_name_%j_without_spending_the_invite",
    async (name) => {
      const code = await invite();
      await expect(building.join(code, name)).rejects.toMatchObject({ status: 400 });
      await expect(building.join(code, " Rita ")).resolves.toBeTypeOf("string");
      expect(await floor(owner, "Rita")).toBeDefined();
    },
  );

  it("stores_no_code_or_key_in_clear", async () => {
    const code = await invite();
    const rita = await joinAs("Rita");
    const connectCode = await building.createConnectCode(rita);
    const device = await connect(rita);
    const dump = store.dump();
    for (const secret of [code, rita, connectCode, device, owner]) {
      expect(dump).not.toContain(secret.split(".").at(-1));
    }
  });
});

describe("building reports", () => {
  it("shows_agents_and_marks_the_floor_offline_after_150_seconds", async () => {
    const rita = await joinAs("Rita");
    await building.report(await connect(rita), { agents: [agent()] });
    time += 150_000;
    expect(await floor(owner, "Rita")).toMatchObject({ online: true, agents: [agent()] });
    time += 1_000;
    expect(await floor(owner, "Rita")).toMatchObject({ online: false, agents: [] });
  });

  it("a_new_connection_replaces_the_old_one", async () => {
    const first = await connect(owner);
    const second = await connect(owner);
    await expect(building.report(first, { agents: [] })).rejects.toMatchObject({ status: 401 });
    await expect(building.report(second, { agents: [] })).resolves.toBeUndefined();
  });

  it("uses_a_connect_code_once_within_15_minutes", async () => {
    const code = await building.createConnectCode(owner);
    await building.claimConnectCode(code);
    await expect(building.claimConnectCode(code)).rejects.toMatchObject({ status: 410 });
    const late = await building.createConnectCode(owner);
    time += HOUR / 4;
    await expect(building.claimConnectCode(late)).rejects.toMatchObject({ status: 410 });
  });

  it.each([
    ["extra agent field", { agents: [agent("a1b2c3d4", { path: "/x" })] }],
    ["extra field", { agents: [], host: "pc" }],
    ["unknown status", { agents: [agent("a1b2c3d4", { status: "error" })] }],
    ["repeated ids", { agents: [agent(), agent()] }],
    ["unsafe id", { agents: [agent("../secret")] }],
    ["21 agents", { agents: Array.from({ length: 21 }, (_, index) => agent(`agent${1000 + index}`)) }],
    ["no list", { agents: "x" }],
    ["null", null],
  ])("rejects_%s", async (_label, body) => {
    await expect(building.report(await connect(owner), body)).rejects.toMatchObject({ status: 400 });
  });

  it("never_sends_secrets_in_the_view", async () => {
    const device = await connect(owner);
    await building.report(device, { agents: [agent()] });
    expect(Object.keys(await building.view(owner)).sort()).toEqual(["floors", "me"]);
    expect(Object.keys((await building.view(owner)).floors[0]).sort()).toEqual([
      "agents", "id", "isOwner", "name", "online",
    ]);
  });
});
