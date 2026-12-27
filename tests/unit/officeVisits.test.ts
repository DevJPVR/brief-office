import { describe, expect, it } from "vitest";
import { applyAgentCollisionBumps } from "@/features/retro-office/systems/NavigationSystem";
import * as defaults from "@/features/retro-office/core/furnitureDefaults";
import { buildWalkMap, explore } from "@/features/retro-office/core/visitPaths";
import type { FurnitureItem, RenderAgent } from "@/features/retro-office/core/types";
import { planVisits, shareDesks, type CallAction } from "@/features/retro-office/core/visits";

const furniture = [
  defaults.ensureOfficePingPongTable,
  defaults.ensureOfficeAtm,
  defaults.ensureOfficeSmsBooth,
  defaults.ensureOfficePhoneBooth,
  defaults.ensureOfficeServerRoom,
  defaults.ensureOfficeGymRoom,
  defaults.ensureOfficeQaLab,
  defaults.ensureOfficeJukebox,
  defaults.ensureOfficeKanbanBoard,
].reduce<FurnitureItem[]>((items, ensure) => ensure(items), defaults.materializeDefaults("office"));
const map = buildWalkMap(furniture);
const agent = (id: string, extra: Partial<RenderAgent> = {}) =>
  ({
    id, name: id, status: "idle", color: "#fff", item: "globe", x: 450, y: 420, targetX: 450, targetY: 420,
    path: [], facing: 0, frame: 0, walkSpeed: 1, phaseOffset: 0, state: "standing", ...extra,
  }) as RenderAgent;
const action = (extra: Partial<CallAction> = {}): CallAction => ({
  kind: "call", pose: "stand", people: 1, seconds: 10, lines: ["a", "b"], ...extra,
});
const plan = (item: FurnitureItem, agents: RenderAgent[], extra: Partial<CallAction> = {}) =>
  planVisits({ item, action: action(extra), agents, furniture, map, now: 0 });
const find = (type: string) => furniture.find((item) => item.type === type)!;

describe("visits to office objects", () => {
  it("never calls someone who is working, has an error or is playing", () => {
    const busy = [agent("a", { status: "working" }), agent("b", { status: "error" }), agent("c", { pingPongUntil: 5 })];
    expect(plan(find("fridge"), busy)).toEqual([]);
    expect(plan(find("fridge"), [...busy, agent("d")]).map(({ agentId }) => agentId)).toEqual(["d"]);
  });

  it("gives everyone in a group a place of their own", () => {
    const people = Array.from({ length: 9 }, (_, index) => agent(`a${index}`));
    const visits = plan(find("jukebox"), people, { pose: "dance", people: 6 }).map(({ visit }) => visit);
    expect(visits).toHaveLength(6);
    visits.forEach((a, index) =>
      visits.slice(index + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(38)),
    );
  });

  it("does not call more people to an object that is already full", () => {
    const [first] = plan(find("fridge"), [agent("a"), agent("b")]);
    const there = agent(first.agentId, { visit: first.visit });
    expect(plan(find("fridge"), [there, agent("z")])).toEqual([]);
  });

  it("prefers someone who is not already on their way somewhere", () => {
    const [first] = plan(find("fridge"), [agent("a")]);
    expect(plan(find("atm"), [agent("a", { visit: first.visit }), agent("b", { x: 150, y: 620 })])[0].agentId).toBe("b");
  });

  it("does not push someone who was called off their place", () => {
    const [{ visit }] = plan(find("fridge"), [agent("a")]);
    const [called] = applyAgentCollisionBumps({ agents: [agent("a", { visit }), agent("b")], now: 0 });
    expect(called.bumpedUntil).toBeUndefined();
  });

  it("finds a way out of every room, back to the middle of the office", () => {
    const rooms = { gym: [1180, 330], qa: [1450, 330], art: [350, 160], meeting: [150, 30], servers: [60, 640] };
    for (const [room, [x, y]] of Object.entries(rooms)) {
      const path = explore(map, { x, y }).pathTo({ x: 450, y: 420 });
      const straight = Math.hypot(x - 450, y - 420);
      expect(path.length, room).toBeGreaterThan(straight / 15);
      path.slice(1).forEach((point, index) =>
        expect(Math.hypot(point.x - path[index].x, point.y - path[index].y), room).toBeLessThan(16),
      );
    }
  });

  it("shares desks without repeating and leaves the rest without one", () => {
    expect(shareDesks(["c", "a", "b"], 2)).toEqual({ a: 0, b: 1 });
  });
});
