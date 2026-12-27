import { describe, expect, it } from "vitest";
import { noticesBetween } from "@building/lib/notices";
import type { BuildingView, FloorAgent } from "@building/lib/service";

const agent = (status: FloorAgent["status"], extra: Partial<FloorAgent> = {}): FloorAgent => ({ id: "a1", name: "Site", status, ...extra });
const view = (mine: FloorAgent[], theirs: FloorAgent[] = []) =>
  ({
    me: { id: "me", isAdmin: false },
    floors: [
      { id: "me", name: "Ana", online: true, agents: mine },
      { id: "other", name: "Rita", online: true, agents: theirs },
    ],
    myAgents: [],
    blocked: [],
  }) as unknown as BuildingView;
const titles = (before: BuildingView, after: BuildingView) => noticesBetween(before, after).map(({ title }) => title);

describe("building notices", () => {
  it("tells_when_an_agent_finishes_or_needs_an_answer", () => {
    expect(titles(view([agent("working")]), view([agent("idle")]))).toEqual(["Site terminou"]);
    expect(titles(view([agent("working")]), view([agent("idle", { waiting: true })]))).toEqual(["Site está à tua espera"]);
  });

  it("says_nothing_twice_or_about_agents_that_come_and_go", () => {
    const waiting = view([agent("idle", { waiting: true })]);
    expect(titles(waiting, waiting)).toEqual([]);
    expect(titles(waiting, view([agent("idle")]))).toEqual([]);
    expect(titles(view([]), view([agent("idle")]))).toEqual([]);
    expect(titles(view([agent("working")]), view([]))).toEqual([]);
  });

  it("never_tells_about_the_agents_of_others", () => {
    expect(titles(view([], [agent("working")]), view([], [agent("idle")]))).toEqual([]);
  });

  it("tells_about_new_requests_for_help_and_who_answers", () => {
    const withHelp = (floorId: string, helpers: { id: string; name: string }[] = []) => {
      const next = view([]);
      const floor = next.floors.find(({ id }) => id === floorId)!;
      floor.help = { text: "Ajuda?", at: 1, helpers };
      return next;
    };
    expect(titles(view([]), withHelp("other"))).toEqual(["Rita precisa de ajuda"]);
    expect(titles(withHelp("other"), withHelp("other"))).toEqual([]);
    expect(titles(view([]), withHelp("me"))).toEqual([]);
    expect(titles(withHelp("me"), withHelp("me", [{ id: "other", name: "Rita" }]))).toEqual(["Rita vai ajudar-te"]);
  });
});
