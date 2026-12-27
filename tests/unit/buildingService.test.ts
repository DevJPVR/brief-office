// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createBuilding, type Building } from "../../apps/building/lib/service";
import { createMemoryStore } from "../../apps/building/lib/store";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
let time: number;
let store: ReturnType<typeof createMemoryStore>;
let building: Building;
let admin: string;

const identity = (name: string, extra = {}) => ({
  email: `${name.toLowerCase()}@empresa.example`,
  name,
  subject: `google-${name}`,
  ...extra,
});
const loginAs = (name: string, extra = {}) => building.login(identity(name, extra));

beforeEach(async () => {
  time = Date.parse("2026-01-01T10:00:00Z");
  store = createMemoryStore(() => time);
  building = createBuilding({ store, adminEmail: "Ana@empresa.example", now: () => time });
  admin = await loginAs("Ana");
});

const connect = async (session: string) => building.claimConnectCode(await building.createConnectCode(session));
const agent = (id = "a1b2c3d4", extra = {}) => ({ id, name: "Site", status: "working", ...extra });
const idOf = async (session: string) => (await building.view(session)).me.id;
const floor = async (session: string, name: string) =>
  (await building.view(session)).floors.find((entry) => entry.name === name);

describe("building accounts", () => {
  it("gives_the_same_floor_to_the_same_email", async () => {
    const first = await loginAs("Rita");
    const second = await loginAs("Rita", { email: "RITA@empresa.example" });
    expect(await idOf(second)).toBe(await idOf(first));
    expect((await building.view(admin)).floors).toHaveLength(2);
  });

  it("does_not_hand_data_to_someone_who_inherits_the_email", async () => {
    const old = await loginAs("Rita");
    const device = await connect(old);
    await building.report(device, { agents: [agent()] });
    time += MINUTE;
    await building.report(device, { agents: [] });
    const heir = await loginAs("Rita", { subject: "google-other" });
    await expect(building.view(old)).rejects.toMatchObject({ status: 401 });
    await expect(building.report(device, { agents: [] })).rejects.toMatchObject({ status: 401 });
    expect(await building.history(heir, 7)).toEqual([]);
  });

  it("marks_only_the_configured_email_as_admin", async () => {
    const rita = await loginAs("Rita");
    expect((await building.view(admin)).me.isAdmin).toBe(true);
    expect(await building.view(rita)).toMatchObject({ me: { isAdmin: false }, blocked: [] });
  });

  it("revoked_people_lose_everything_and_cannot_return_until_allowed", async () => {
    const rita = await loginAs("Rita");
    const id = await idOf(rita);
    const device = await connect(rita);
    const pending = await building.createConnectCode(rita);
    await building.report(device, { agents: [agent()] });
    time += MINUTE;
    await building.report(device, { agents: [] });
    await building.removeMember(admin, id);
    await expect(building.view(rita)).rejects.toMatchObject({ status: 401 });
    await expect(building.report(device, { agents: [] })).rejects.toMatchObject({ status: 401 });
    await expect(building.claimConnectCode(pending)).rejects.toMatchObject({ status: 410 });
    await expect(loginAs("Rita")).rejects.toMatchObject({ status: 403 });
    expect((await building.view(admin)).blocked).toEqual([{ id, name: "Rita" }]);
    await building.restoreAccess(admin, id);
    const again = await loginAs("Rita");
    expect(await building.history(again, 7)).toEqual([]);
  });

  it("people_can_delete_their_account_and_come_back_empty", async () => {
    const rita = await loginAs("Rita");
    await building.report(await connect(rita), { agents: [agent()] });
    time += 10 * MINUTE;
    await building.removeMember(rita, await idOf(rita));
    expect(store.dump()).not.toContain("rita@");
    expect(store.dump()).not.toContain("Site");
    expect(await building.history(await loginAs("Rita"), 7)).toEqual([]);
  });

  it("protects_admin_actions", async () => {
    const rita = await loginAs("Rita");
    const rui = await loginAs("Rui");
    await expect(building.removeMember(rui, await idOf(rita))).rejects.toMatchObject({ status: 403 });
    await expect(building.restoreAccess(rui, await idOf(rita))).rejects.toMatchObject({ status: 403 });
    await expect(building.removeMember(admin, "unknown")).rejects.toMatchObject({ status: 404 });
  });

  it("ends_sessions_on_logout_and_after_7_days", async () => {
    const other = await loginAs("Ana");
    await building.logout(other);
    await expect(building.view(other)).rejects.toMatchObject({ status: 401 });
    time += 7 * DAY;
    await expect(building.view(admin)).rejects.toMatchObject({ status: 401 });
  });

  it("limits_the_building_to_60_people", async () => {
    for (let index = 1; index < 60; index += 1) await loginAs(`P${index}`);
    await expect(loginAs("Extra")).rejects.toMatchObject({ status: 409 });
    await expect(loginAs("P1")).resolves.toBeTypeOf("string");
  });

  it("cleans_profile_names", async () => {
    const long = await loginAs("Rita", { name: ` ${"x".repeat(50)}\u200b` });
    const empty = await loginAs("Rui", { name: " " });
    const names = (await building.view(long)).floors.map((entry) => entry.name);
    expect(names).toEqual(["Ana", "rui", "x".repeat(40)]);
    expect(await idOf(empty)).toBeTruthy();
  });

  it("stores_no_code_or_key_in_clear", async () => {
    const connectCode = await building.createConnectCode(admin);
    const device = await connect(admin);
    for (const secret of [admin, connectCode, device]) {
      expect(store.dump()).not.toContain(secret.split(".").at(-1));
    }
  });
});

describe("building reports", () => {
  it("shows_agents_and_marks_the_floor_offline_after_150_seconds", async () => {
    const rita = await loginAs("Rita");
    await building.report(await connect(rita), { agents: [agent()] });
    time += 150_000;
    expect(await floor(admin, "Rita")).toMatchObject({ online: true, agents: [{ name: "Site", status: "working" }] });
    time += 1_000;
    expect(await floor(admin, "Rita")).toMatchObject({ online: false, agents: [] });
  });

  it("joins_the_agents_of_several_computers", async () => {
    const [laptop, desktop] = [await connect(admin), await connect(admin)];
    await building.report(laptop, { agents: [agent()] });
    await building.report(desktop, { agents: [agent("a1b2c3d4", { name: "Loja" })] });
    const { agents } = (await floor(admin, "Ana"))!;
    expect(agents.map(({ name }) => name).sort()).toEqual(["Loja", "Site"]);
    expect(new Set(agents.map(({ id }) => id)).size).toBe(2);
  });

  it("replaces_the_quietest_computer_beyond_5", async () => {
    const devices = [];
    for (let index = 0; index < 5; index += 1) {
      devices.push(await connect(admin));
      time += 1000;
    }
    await building.report(devices[0], { agents: [] });
    const sixth = await connect(admin);
    await expect(building.report(devices[1], { agents: [] })).rejects.toMatchObject({ status: 401 });
    await expect(building.report(devices[0], { agents: [] })).resolves.toBeUndefined();
    await expect(building.report(sixth, { agents: [] })).resolves.toBeUndefined();
  });

  it("uses_a_connect_code_once_within_15_minutes", async () => {
    const code = await building.createConnectCode(admin);
    const results = await Promise.allSettled([building.claimConnectCode(code), building.claimConnectCode(code)]);
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    const late = await building.createConnectCode(admin);
    time += 15 * MINUTE;
    await expect(building.claimConnectCode(late)).rejects.toMatchObject({ status: 410 });
  });

  it.each([
    ["extra agent field", { agents: [agent("a1b2c3d4", { path: "/x" })] }],
    ["extra field", { agents: [], host: "pc" }],
    ["unknown status", { agents: [agent("a1b2c3d4", { status: "error" })] }],
    ["repeated ids", { agents: [agent(), agent()] }],
    ["unsafe id", { agents: [agent("../secret")] }],
    ["empty name", { agents: [agent("a1b2c3d4", { name: " \u0000" })] }],
    ["long name", { agents: [agent("a1b2c3d4", { name: "x".repeat(41) })] }],
    ["21 agents", { agents: Array.from({ length: 21 }, (_, index) => agent(`agent${1000 + index}`)) }],
    ["no list", { agents: "x" }],
    ["null", null],
  ])("rejects_%s", async (_label, body) => {
    await expect(building.report(await connect(admin), body)).rejects.toMatchObject({ status: 400 });
  });

  it("never_sends_emails_or_secrets_in_the_view", async () => {
    await building.report(await connect(admin), { agents: [agent()] });
    const view = await building.view(admin);
    expect(Object.keys(view).sort()).toEqual(["blocked", "floors", "me", "myAgents"]);
    expect(Object.keys(view.floors[0]).sort()).toEqual(["agents", "id", "name", "online"]);
    expect(Object.keys(view.floors[0].agents[0]).sort()).toEqual(["id", "name", "status"]);
    expect(JSON.stringify(view)).not.toContain("@");
  });
});

describe("building history", () => {
  const start = Date.parse("2026-01-01T10:00:00Z");

  it("records_a_period_while_working_and_when_it_ends", async () => {
    const device = await connect(admin);
    await building.report(device, { agents: [agent()] });
    time += MINUTE;
    await building.report(device, { agents: [agent()] });
    time += MINUTE;
    expect(await building.history(admin, 7)).toEqual([
      { name: "Site", since: start, until: start + 2 * MINUTE, ongoing: true },
    ]);
    await building.report(device, { agents: [agent("a1b2c3d4", { status: "idle" })] });
    time += 30 * MINUTE;
    expect(await building.history(admin, 7)).toEqual([
      { name: "Site", since: start, until: start + 2 * MINUTE, ongoing: false },
    ]);
  });

  it("does_not_count_time_without_signal", async () => {
    const device = await connect(admin);
    await building.report(device, { agents: [agent()] });
    time += MINUTE;
    await building.report(device, { agents: [agent()] });
    time += 8 * 60 * MINUTE;
    expect((await building.history(admin, 7))[0]).toMatchObject({ until: start + MINUTE, ongoing: false });
    await building.report(device, { agents: [agent()] });
    expect(await building.history(admin, 7)).toMatchObject([
      { since: time, ongoing: true },
      { since: start, until: start + MINUTE, ongoing: false },
    ]);
  });

  it("keeps_the_open_period_of_a_replaced_computer", async () => {
    await building.report(await connect(admin), { agents: [agent()] });
    time += MINUTE;
    for (let index = 0; index < 5; index += 1) await connect(admin);
    expect(await building.history(admin, 7)).toHaveLength(1);
  });

  it("is_private_even_from_the_admin", async () => {
    const rita = await loginAs("Rita");
    await building.report(await connect(rita), { agents: [agent()] });
    expect(await building.history(rita, 7)).toHaveLength(1);
    expect(await building.history(admin, 7)).toEqual([]);
  });

  it("expires_after_90_days_and_limits_the_range", async () => {
    const device = await connect(admin);
    await building.report(device, { agents: [agent()] });
    time += MINUTE;
    await building.report(device, { agents: [] });
    time += 8 * DAY;
    admin = await loginAs("Ana");
    expect(await building.history(admin, 7)).toEqual([]);
    expect(await building.history(admin, 30)).toHaveLength(1);
    time += 82 * DAY;
    expect(store.dump()).not.toContain("Site");
    for (const days of [0, 91, 1.5, Number.NaN]) {
      await expect(building.history(await loginAs("Ana"), days)).rejects.toMatchObject({ status: 400 });
    }
  });
});

describe("agents waiting for an answer", () => {
  it("are_only_shown_as_waiting_to_their_own_user", async () => {
    const rita = await loginAs("Rita");
    await building.report(await connect(rita), { agents: [agent("a1b2c3d4", { status: "idle", waiting: true })] });
    expect((await floor(rita, "Rita"))?.agents[0]).toMatchObject({ status: "idle", waiting: true });
    expect((await floor(admin, "Rita"))?.agents[0]).not.toHaveProperty("waiting");
  });

  it("cannot_be_working_at_the_same_time", async () => {
    const device = await connect(admin);
    for (const extra of [{ waiting: true }, { status: "idle", waiting: "yes" }]) {
      await expect(building.report(device, { agents: [agent("a1b2c3d4", extra)] })).rejects.toMatchObject({ status: 400 });
    }
  });
});
