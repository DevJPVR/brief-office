import type { Period } from "./service";

export type HistoryDay = {
  start: number;
  agents: { name: string; total: number; periods: Period[] }[];
};

const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0);

/** Groups periods by the viewer's own calendar day, newest first, then by agent. */
export const groupHistory = (periods: Period[]): HistoryDay[] => {
  const days = new Map<number, Map<string, Period[]>>();
  for (const period of periods) {
    const start = startOfDay(period.since);
    const agents = days.get(start) ?? new Map<string, Period[]>();
    days.set(start, agents.set(period.name, [...(agents.get(period.name) ?? []), period]));
  }
  return [...days]
    .sort(([a], [b]) => b - a)
    .map(([start, agents]) => ({
      start,
      agents: [...agents]
        .map(([name, own]) => ({
          name,
          total: own.reduce((sum, { since, until }) => sum + until - since, 0),
          periods: own.sort((a, b) => a.since - b.since),
        }))
        .sort((a, b) => b.total - a.total),
    }));
};
