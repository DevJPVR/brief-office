import { describe, expect, it } from "vitest";
import { OBJECTS } from "@building/lib/objects";
import * as defaults from "@/features/retro-office/core/furnitureDefaults";
import { ITEM_METADATA } from "@/features/retro-office/core/geometry";
import { buildWalkMap } from "@/features/retro-office/core/visitPaths";
import type { FurnitureItem, RenderAgent } from "@/features/retro-office/core/types";
import { planVisits } from "@/features/retro-office/core/visits";

/** The floor as the building draws it, with every room added. */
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

describe("objects in the building", () => {
  it("knows every object there is, except walls", () => {
    const types = new Set([...Object.keys(ITEM_METADATA), ...furniture.map(({ type }) => type)]);
    types.delete("wall");
    expect([...types].filter((type) => !OBJECTS[type])).toEqual([]);
  });

  it("has a place an agent can reach at every object that calls one", () => {
    const map = buildWalkMap(furniture);
    const agent = { id: "a", status: "idle", x: 450, y: 420 } as RenderAgent;
    const stuck = furniture.filter((item) => {
      const action = OBJECTS[item.type]?.action;
      if (action?.kind !== "call") return false;
      return planVisits({ item, action, agents: [agent], furniture, map, now: 0 }).every(({ path, visit }) =>
        // The last step may go on top of a seat or a machine, never across the office.
        Math.hypot(path[path.length - 2].x - visit.x, path[path.length - 2].y - visit.y) > 60,
      );
    });
    expect(stuck.map(({ type, x, y }) => `${type} ${x},${y}`)).toEqual([]);
  });
});
