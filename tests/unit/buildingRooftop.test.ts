import { describe, expect, it } from "vitest";
import { createRooftop, ROOFTOP_CAPACITY, STATIONS, type Rooftop } from "../../apps/building/lib/rooftop";

/** Same numbers every run. */
const seeded = () => {
  let state = 7;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
};
const agents = (count: number, working = false) =>
  Array.from({ length: count }, (_, index) => ({ key: `a${index}`, working }));
const places = ({ walkers }: Rooftop) => [...walkers.values()].map(({ station, spot }) => `${station}:${spot}`);

describe("rooftop", () => {
  it("gives_everyone_their_own_place_even_when_full_and_over_time", () => {
    const rooftop = createRooftop(seeded());
    rooftop.sync(agents(ROOFTOP_CAPACITY + 5), 0);
    expect(rooftop.walkers.size).toBe(ROOFTOP_CAPACITY);
    expect(new Set(places(rooftop)).size).toBe(ROOFTOP_CAPACITY);
    rooftop.sync(agents(30), 0);
    for (let now = 0; now < 300; now += 0.1) rooftop.step(now, 0.1);
    expect(new Set(places(rooftop)).size).toBe(30);
  });

  it("moves_agents_between_activities", () => {
    const rooftop = createRooftop(seeded());
    rooftop.sync(agents(1), 0);
    const seen = new Set<number>();
    for (let now = 0; now < 600; now += 0.1) {
      rooftop.step(now, 0.1);
      const [walker] = rooftop.walkers.values();
      if (walker.path.length === 0) seen.add(walker.station);
    }
    expect(seen.size).toBeGreaterThan(5);
  });

  it("walks_when_called_and_fills_the_activity_with_those_not_working_first", () => {
    const rooftop = createRooftop(seeded());
    const pair = STATIONS.find(({ id }) => id === "pingue")!;
    rooftop.sync([{ key: "busy", working: true }, { key: "one", working: false }, { key: "two", working: false }], 0);
    for (const walker of rooftop.walkers.values()) walker.until = Infinity;
    rooftop.call("pingue", 0);
    const going = [...rooftop.walkers.values()].filter(({ station }) => STATIONS[station] === pair);
    expect(going.map(({ key }) => key).sort()).toEqual(["one", "two"]);
    for (let now = 0; now < 24; now += 0.1) rooftop.step(now, 0.1);
    expect(rooftop.here("pingue")).toHaveLength(2);
    expect(rooftop.call("pingue", 24)).toBe(0);
    expect(rooftop.call("nada", 24)).toBe(0);
  });

  it("fills_an_activity_even_when_those_there_were_about_to_leave", () => {
    for (const { id, spots } of STATIONS) {
      const rooftop = createRooftop(seeded());
      rooftop.sync(agents(25), 0);
      for (const walker of rooftop.walkers.values()) walker.until = 1;
      rooftop.call(id, 0);
      let most = 0;
      for (let now = 0; now < 30; now += 0.1) {
        rooftop.step(now, 0.1);
        most = Math.max(most, rooftop.here(id).length);
      }
      expect(most, id).toBe(spots.length);
    }
  });

  it("frees_the_place_of_an_agent_that_leaves", () => {
    const rooftop = createRooftop(seeded());
    rooftop.sync(agents(1), 0);
    rooftop.call("telescopio", 0, true);
    expect(rooftop.here("telescopio")).toHaveLength(1);
    rooftop.sync([{ key: "new", working: false }], 1);
    rooftop.call("telescopio", 1, true);
    expect(rooftop.here("telescopio").map(({ key }) => key)).toEqual(["new"]);
  });
});
