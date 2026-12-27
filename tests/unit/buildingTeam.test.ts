// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createBuilding, type Building } from "@building/lib/service";
import { createMemoryStore } from "@building/lib/store";
import { searchTips } from "@building/lib/tips";

const HOUR = 60 * 60_000;
let time: number;
let store: ReturnType<typeof createMemoryStore>;
let building: Building;
let ana: string;
let rita: string;

const loginAs = (name: string) =>
  building.login({ email: `${name.toLowerCase()}@empresa.example`, name, subject: `google-${name}` });
const idOf = async (session: string) => (await building.view(session)).me.id;
const floor = async (session: string, name: string) =>
  (await building.view(session)).floors.find((entry) => entry.name === name);

beforeEach(async () => {
  time = Date.parse("2026-01-07T10:00:00Z");
  store = createMemoryStore(() => time);
  building = createBuilding({ store, adminEmail: "ana@empresa.example", now: () => time });
  ana = await loginAs("Ana");
  rita = await loginAs("Rita");
});

describe("what people say about themselves", () => {
  it("is_seen_by_everyone_and_fades_after_twelve_hours", async () => {
    await building.setPresence(rita, { mode: "focus", text: "  A fechar\na proposta " });
    expect((await floor(ana, "Rita"))?.presence).toEqual({ mode: "focus", text: "A fechar a proposta" });
    time += 12 * HOUR;
    expect(await floor(ana, "Rita")).not.toHaveProperty("presence");
  });

  it("can_be_taken_back_and_is_erased_with_the_account", async () => {
    await building.setPresence(rita, { mode: "meeting", text: "" });
    await building.setPresence(rita, { mode: null });
    expect(await floor(ana, "Rita")).not.toHaveProperty("presence");
    await building.setPresence(rita, { mode: "free", text: "segredo" });
    await building.removeMember(rita, await idOf(rita));
    expect(store.dump()).not.toContain("segredo");
  });

  it("refuses_what_it_does_not_know", async () => {
    for (const body of [{ mode: "away", text: "" }, { mode: "free" }, { mode: "free", text: 3 }, { mode: "free", text: "a".repeat(81) }, { mode: "free", text: "", id: "x" }]) {
      await expect(building.setPresence(rita, body)).rejects.toMatchObject({ status: 400 });
    }
    await expect(building.setPresence("nobody", { mode: null })).rejects.toMatchObject({ status: 401 });
  });
});

describe("asking for help", () => {
  const ask = async () => {
    await building.askForHelp(rita, { text: "Quem me ajuda?" });
    return (await floor(ana, "Rita"))!.help!;
  };

  it("lets_colleagues_offer_and_the_person_close_it", async () => {
    const { at } = await ask();
    const id = await idOf(rita);
    await building.offerHelp(ana, id, { at, helping: true });
    expect((await floor(rita, "Rita"))?.help).toMatchObject({ text: "Quem me ajuda?", helpers: [{ name: "Ana" }] });
    await building.offerHelp(ana, id, { at, helping: false });
    expect((await floor(rita, "Rita"))?.help?.helpers).toEqual([]);
    await building.askForHelp(rita, { text: null });
    expect(await floor(ana, "Rita")).not.toHaveProperty("help");
  });

  it("does_not_carry_offers_over_to_another_request", async () => {
    const { at } = await ask();
    const id = await idOf(rita);
    await building.offerHelp(ana, id, { at, helping: true });
    time += 1000;
    await building.askForHelp(rita, { text: "Outra coisa" });
    expect((await floor(ana, "Rita"))?.help?.helpers).toEqual([]);
    await expect(building.offerHelp(ana, id, { at, helping: true })).rejects.toMatchObject({ status: 409 });
  });

  it("refuses_empty_requests_and_helping_oneself", async () => {
    await expect(building.askForHelp(rita, { text: "  " })).rejects.toMatchObject({ status: 400 });
    const { at } = await ask();
    await expect(building.offerHelp(rita, await idOf(rita), { at, helping: true })).rejects.toMatchObject({ status: 400 });
  });

  it("fades_after_a_week_and_leaves_with_the_person", async () => {
    const { at } = await ask();
    await building.offerHelp(ana, await idOf(rita), { at, helping: true });
    const anaId = await idOf(ana);
    await building.removeMember(ana, anaId);
    expect((await floor(rita, "Rita"))?.help?.helpers).toEqual([]);
    expect(store.dump()).not.toContain(anaId);
    time += 7 * 24 * HOUR - 1;
    rita = await loginAs("Rita");
    expect(await floor(rita, "Rita")).toHaveProperty("help");
    time += 1;
    expect(await floor(rita, "Rita")).not.toHaveProperty("help");
  });
});

describe("the week of the team", () => {
  // 7 January 2026 is a Wednesday.
  const items = [{ project: "Site", text: "Página nova no ar" }];

  it("shows_only_what_each_person_chose_to_share", async () => {
    const token = await building.claimConnectCode(await building.createConnectCode(rita));
    const work = (name: string, id: string) => ({ id, name, status: "working" });
    await building.report(token, { agents: [work("Segredo", "a1b2c3d4"), work("Site", "a1b2c3d5"), work("Site 2", "a1b2c3d6")] });
    time += 60_000;
    await building.report(token, { agents: [] });
    expect(await building.week(rita, 0)).toEqual({ week: "2026-01-05", parts: [], suggestions: ["Segredo", "Site"] });
    await building.shareWeek(rita, { week: "2026-01-05", items });
    const seen = await building.week(ana, 0);
    expect(seen).toMatchObject({ parts: [{ name: "Rita", items }], suggestions: [] });
    expect(JSON.stringify(seen)).not.toContain("Segredo");
    await building.shareWeek(rita, { week: "2026-01-05", items: [] });
    expect((await building.week(ana, 0)).parts).toEqual([]);
  });

  it("moves_to_last_week_on_monday_and_closes_after_that", async () => {
    await building.shareWeek(rita, { week: "2026-01-05", items });
    time = Date.parse("2026-01-12T09:00:00Z");
    ana = await loginAs("Ana");
    expect((await building.week(ana, 0)).parts).toEqual([]);
    expect(await building.week(ana, 1)).toMatchObject({ week: "2026-01-05", parts: [{ name: "Rita" }] });
    await expect(building.shareWeek(ana, { week: "2025-12-29", items })).rejects.toMatchObject({ status: 409 });
  });

  it("is_erased_with_the_account", async () => {
    await building.shareWeek(rita, { week: "2026-01-05", items });
    await building.removeMember(rita, await idOf(rita));
    expect(store.dump()).not.toContain("Página nova");
  });

  it("refuses_incomplete_lines", async () => {
    for (const bad of [[{ project: "", text: "x" }], [{ project: "x", text: " " }], [{ project: "x" }], Array(13).fill(items[0])]) {
      await expect(building.shareWeek(rita, { week: "2026-01-05", items: bad })).rejects.toMatchObject({ status: 400 });
    }
  });
});

describe("tips", () => {
  const add = async () => {
    await building.addTip(rita, { title: "Rever textos", text: "Lê isto\ne sugere melhorias" });
    return (await building.tips(rita))[0].id;
  };

  it("puts_the_most_useful_first_and_counts_each_person_once", async () => {
    const id = await add();
    time += 1000;
    await building.addTip(ana, { title: "Outro", text: "x" });
    for (const session of [ana, ana, rita]) await building.markTip(session, id, { useful: true });
    const [first, second] = await building.tips(ana);
    expect(first).toMatchObject({ title: "Rever textos", text: "Lê isto\ne sugere melhorias", author: { name: "Rita" }, useful: 2, usefulToMe: true });
    expect(second).toMatchObject({ title: "Outro", useful: 0 });
    await building.markTip(ana, id, { useful: false });
    expect((await building.tips(ana))[0]).toMatchObject({ useful: 1, usefulToMe: false });
  });

  it("are_deleted_only_by_their_author_or_the_admin", async () => {
    await building.addTip(ana, { title: "Da Ana", text: "x" });
    const [{ id }] = await building.tips(rita);
    await expect(building.removeTip(rita, id)).rejects.toMatchObject({ status: 403 });
    await building.addTip(rita, { title: "Da Rita", text: "x" });
    const own = (await building.tips(rita)).find(({ title }) => title === "Da Rita")!.id;
    await building.removeTip(ana, own);
    await expect(building.markTip(rita, own, { useful: true })).rejects.toMatchObject({ status: 404 });
  });

  it("leave_with_their_author", async () => {
    const id = await add();
    await building.markTip(ana, id, { useful: true });
    await building.addTip(ana, { title: "Da Ana", text: "x" });
    const kept = (await building.tips(rita)).find(({ title }) => title === "Da Ana")!;
    await building.markTip(rita, kept.id, { useful: true });
    await building.removeMember(rita, await idOf(rita));
    expect(await building.tips(ana)).toMatchObject([{ title: "Da Ana", useful: 0 }]);
    expect(store.dump()).not.toContain("sugere melhorias");
  });

  it("refuses_empty_or_huge_tips", async () => {
    for (const body of [{ title: "", text: "x" }, { title: "x", text: "" }, { title: "x", text: "a".repeat(3001) }]) {
      await expect(building.addTip(rita, body)).rejects.toMatchObject({ status: 400 });
    }
  });
});

describe("searching tips", () => {
  it("finds_words_without_accents_in_any_order", () => {
    const tip = { id: "1", title: "Revisão", text: "português europeu", at: 0, author: { id: "a", name: "Rita" }, useful: 0, usefulToMe: false };
    expect(searchTips([tip], "europeu revisao")).toEqual([tip]);
    expect(searchTips([tip], "inglês")).toEqual([]);
  });
});
