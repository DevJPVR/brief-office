import { BuildingError } from "./records";
import type { Task } from "./tasks";

const API = "https://api.clickup.com/api/v2";
/** ClickUp allows 100 requests a minute for each key, shared by the whole building. */
const TASKS_MS = 60_000;
const PEOPLE_MS = 60 * 60_000;
const PAGE = 100;
const MAX_PAGES = 3;
const TIMEOUT_MS = 10_000;

type RawTask = {
  id: string;
  name: string;
  url?: string;
  due_date?: string | null;
  status?: { status?: string; type?: string; orderindex?: number };
  assignees?: { id: number }[];
  folder?: { name?: string; hidden?: boolean };
  list?: { name?: string };
};
type People = { team: string; ids: Map<string, number> };
export type FoundTasks = { tasks: Task[]; more: boolean };

/** Only ever reads. Keeps answers for a little, so many open boards ask only once. */
export function createClickUp({ token, teamId, fetch = globalThis.fetch, now = Date.now }: {
  token: string;
  /** Needed only when the key opens more than one workspace. */
  teamId?: string;
  fetch?: typeof globalThis.fetch;
  now?: () => number;
}) {
  const kept = new Map<string, { until: number; value: Promise<unknown> }>();
  const keep = <T>(key: string, ms: number, load: () => Promise<T>): Promise<T> => {
    const known = kept.get(key);
    if (known && known.until > now()) return known.value as Promise<T>;
    const value = load();
    kept.set(key, { until: now() + ms, value });
    // A failure is not worth keeping.
    value.catch(() => kept.get(key)?.value === value && kept.delete(key));
    return value;
  };

  const get = async <T>(path: string): Promise<T> => {
    const response = await fetch(`${API}${path}`, {
      headers: { Authorization: token },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => null);
    if (response?.ok) return (await response.json()) as T;
    if (response?.status === 401) throw new BuildingError(502, "A ligação ao ClickUp deixou de funcionar. Avisa quem gere o prédio.");
    if (response?.status === 429) throw new BuildingError(503, "O ClickUp está a receber muitos pedidos. Tenta daqui a um minuto.");
    throw new BuildingError(502, "O ClickUp não respondeu. Tenta de novo.");
  };

  const people = () =>
    keep("people", PEOPLE_MS, async (): Promise<People> => {
      const { teams } = await get<{ teams: { id: string; members?: { user?: { id: number; email?: string } }[] }[] }>("/team");
      const team = teamId ? teams.find(({ id }) => id === teamId) : teams[0];
      if (!team) throw new BuildingError(502, "A chave do ClickUp não abre este espaço de trabalho. Avisa quem gere o prédio.");
      const ids = (team.members ?? []).flatMap(({ user }): [string, number][] => (user?.email ? [[user.email.toLowerCase(), user.id]] : []));
      return { team: team.id, ids: new Map(ids) };
    });

  /** The open tasks of whoever has this email in ClickUp, or null when nobody does. */
  return async (email: string): Promise<FoundTasks | null> => {
    const { team, ids } = await people();
    const person = ids.get(email.toLowerCase());
    if (person === undefined) return null;
    return keep(`tasks:${person}`, TASKS_MS, async () => {
      const found: RawTask[] = [];
      let more = true;
      for (let page = 0; more && page < MAX_PAGES; page += 1) {
        const query = new URLSearchParams({ page: String(page), subtasks: "true", include_closed: "false", order_by: "due_date", "assignees[]": String(person) });
        const { tasks } = await get<{ tasks: RawTask[] }>(`/team/${encodeURIComponent(team)}/task?${query}`);
        found.push(...tasks);
        more = tasks.length === PAGE;
      }
      const tasks = found
        .filter(({ status, assignees }) => status?.type !== "done" && status?.type !== "closed" && assignees?.some(({ id }) => id === person))
        .sort((a, b) => (a.status?.orderindex ?? 0) - (b.status?.orderindex ?? 0))
        .map(({ id, name, url, due_date, status, folder, list }): Task => ({
          id,
          title: name,
          status: status?.status ?? "",
          place: [folder?.hidden ? "" : folder?.name, list?.name].filter(Boolean).join(" · "),
          url: url?.startsWith("https://app.clickup.com/") ? url : `https://app.clickup.com/t/${encodeURIComponent(id)}`,
          due: due_date ? Number(due_date) : null,
        }));
      return { tasks, more };
    });
  };
}
