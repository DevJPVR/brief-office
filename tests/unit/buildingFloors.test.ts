import { describe, expect, it } from "vitest";
import { buildLevels, floorStatus } from "../../apps/building/lib/floors";
import type { Floor } from "../../apps/building/lib/service";

const floor = (id: string, online: boolean, working: number, idle: number): Floor => ({
  id,
  name: id.toUpperCase(),
  online,
  agents: [
    ...Array.from({ length: working }, (_, index) => ({ id: `w${index}`, name: "w", status: "working" as const })),
    ...Array.from({ length: idle }, (_, index) => ({ id: `i${index}`, name: "i", status: "idle" as const })),
  ],
});
const me = { id: "b", isAdmin: false };

describe("buildLevels", () => {
  it("stacks_the_atrium_then_people_then_free_floors", () => {
    const levels = buildLevels({ me, floors: [floor("a", true, 1, 1), floor("b", false, 2, 0)] });
    expect(levels.map(({ number }) => number)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(levels[0]).toMatchObject({ id: "atrio", lit: true, status: "4 agentes de todos os andares" });
    expect(levels[1]).toMatchObject({ id: "a", lit: true, mine: false, status: "2 agentes · 1 a trabalhar" });
    expect(levels[2]).toMatchObject({ id: "b", lit: false, mine: true, status: "desligado", agents: [] });
    expect(levels[3]).toMatchObject({ id: null, name: "Andar livre", lit: false });
  });

  it("adds_no_free_floors_to_a_tall_building", () => {
    const floors = Array.from({ length: 30 }, (_, index) => floor(`p${index}`, true, 0, 0));
    const levels = buildLevels({ me, floors });
    expect(levels).toHaveLength(31);
    expect(levels.every(({ id }) => id !== null)).toBe(true);
  });
});

describe("floorStatus", () => {
  it("uses_singular_and_plural", () => {
    expect(floorStatus(floor("a", true, 0, 0))).toBe("sem agentes");
    expect(floorStatus(floor("a", true, 0, 1))).toBe("1 agente · parado");
    expect(floorStatus(floor("a", true, 0, 2))).toBe("2 agentes · parados");
  });
});
