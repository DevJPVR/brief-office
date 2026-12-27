// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createBuilding, type Building } from "../../apps/building/lib/service";
import { createMemoryStore } from "../../apps/building/lib/store";

const MINUTE = 60_000;
let time: number;
let store: ReturnType<typeof createMemoryStore>;
let building: Building;
let rita: string;
let device: string;

const login = (name: string) => building.login({ email: `${name}@x.example`, name, subject: name });
const connect = async (session: string) => building.claimConnectCode(await building.createConnectCode(session));
const report = (names: string[], token = device) =>
  building.report(token, { agents: names.map((name, index) => ({ id: `abcdef1${index}`, name, status: "working" })) });
const shown = async (session = rita) =>
  (await building.view(session)).floors.find(({ name }) => name === "rita")!.agents.map(({ name }) => name);
const mine = async () => (await building.view(rita)).myAgents;

beforeEach(async () => {
  time = Date.parse("2026-01-01T10:00:00Z");
  store = createMemoryStore(() => time);
  building = createBuilding({ store, adminEmail: "ana@x.example", now: () => time });
  rita = await login("rita");
  device = await connect(rita);
});

describe("changing agents in the building", () => {
  it("renames_every_session_of_the_project_and_survives_a_restart", async () => {
    await report(["loja", "loja 2", "site"]);
    expect((await mine()).map(({ project }) => project)).toEqual(["loja", "site"]);
    await building.changeAgent(rita, { project: "loja", name: "  Loja online " });
    expect(await shown()).toEqual(["Loja online", "Loja online 2", "site"]);
    await report([]);
    await report(["loja"], await connect(rita));
    expect(await shown()).toEqual(["Loja online"]);
    await building.changeAgent(rita, { project: "loja", name: "loja" });
    expect(await shown()).toEqual(["loja"]);
  });

  it("removes_for_everyone_without_telling_others_and_brings_back", async () => {
    const ana = await login("ana");
    await report(["segredo", "segredo 2", "site"]);
    await building.changeAgent(rita, { project: "segredo", hidden: true });
    expect(await shown(ana)).toEqual(["site"]);
    expect(JSON.stringify(await building.view(ana))).not.toContain("segredo");
    await report(["site"]);
    expect(await mine()).toContainEqual({ project: "segredo", name: "segredo", hidden: true, open: false });
    await building.changeAgent(rita, { project: "segredo", hidden: false });
    await report(["segredo"]);
    expect(await shown(ana)).toEqual(["segredo"]);
  });

  it("keeps_history_under_the_new_name_and_stops_it_when_removed", async () => {
    await report(["loja"]);
    time += MINUTE;
    await building.changeAgent(rita, { project: "loja", name: "Nova" });
    await report(["loja"]);
    expect(await building.history(rita, 1)).toMatchObject([{ name: "Nova", ongoing: true }]);
    await building.changeAgent(rita, { project: "loja", hidden: true });
    await report(["loja"]);
    time += MINUTE;
    await report(["loja"]);
    const periods = await building.history(rita, 1);
    expect(periods).toMatchObject([{ ongoing: false }]);
    expect(periods[0].until - periods[0].since).toBe(MINUTE);
  });

  it("does_not_confuse_a_project_whose_name_ends_in_a_number", async () => {
    await report(["Fase 1", "Fase 2"]);
    await building.changeAgent(rita, { project: "Fase 2", name: "Final" });
    expect(await shown()).toEqual(["Fase 1", "Final"]);
  });

  it("only_changes_own_agents_and_refuses_bad_requests", async () => {
    await report(["loja"]);
    const ana = await login("ana");
    await expect(building.changeAgent(ana, { project: "loja", hidden: true })).rejects.toMatchObject({ status: 404 });
    await expect(building.changeAgent("", { project: "loja", hidden: true })).rejects.toMatchObject({ status: 401 });
    for (const wrong of [{}, { name: "" }, { name: "x".repeat(37) }, { name: 1 }, { hidden: "sim" }, { name: "A", hidden: true }]) {
      await expect(building.changeAgent(rita, { project: "loja", ...wrong })).rejects.toMatchObject({ status: 400 });
    }
    for (const project of ["outro", "__proto__", 1]) {
      await expect(building.changeAgent(rita, { project, hidden: true })).rejects.toMatchObject({ status: 404 });
    }
    expect(await shown()).toEqual(["loja"]);
  });

  it("forgets_the_choices_with_the_account", async () => {
    await report(["loja"]);
    await building.changeAgent(rita, { project: "loja", name: "Escolhido" });
    await building.removeMember(rita, (await building.view(rita)).me.id);
    expect(store.dump()).not.toContain("Escolhido");
  });
});
