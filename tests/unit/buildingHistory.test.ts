import { describe, expect, it } from "vitest";
import { groupHistory } from "../../apps/building/lib/history";

const at = (day: number, hour: number) => new Date(2026, 0, day, hour).getTime();
const period = (name: string, since: number, until: number) => ({ name, since, until, ongoing: false });

describe("groupHistory", () => {
  it("groups_by_local_day_and_agent_with_totals", () => {
    const days = groupHistory([
      period("Site", at(2, 9), at(2, 10)),
      period("Loja", at(1, 9), at(1, 10)),
      period("Site", at(1, 14), at(1, 16)),
      period("Site", at(1, 8), at(1, 9)),
    ]);
    expect(days.map(({ start }) => start)).toEqual([at(2, 0), at(1, 0)]);
    expect(days[1].agents.map(({ name, total }) => [name, total / 3_600_000])).toEqual([["Site", 3], ["Loja", 1]]);
    expect(days[1].agents[0].periods.map(({ since }) => since)).toEqual([at(1, 8), at(1, 14)]);
    expect(groupHistory([])).toEqual([]);
  });
});
