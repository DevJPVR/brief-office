// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClickUp } from "@building/lib/clickup";
import { createBuilding } from "@building/lib/service";
import { createMemoryStore } from "@building/lib/store";
import { toColumns, type Task } from "@building/lib/tasks";

const raw = (id: string, more: object = {}) => ({
  id, name: `Tarefa ${id}`, url: `https://app.clickup.com/t/${id}`, due_date: null,
  status: { status: "to do", type: "open", orderindex: 0 }, assignees: [{ id: 7 }],
  folder: { name: "Loja", hidden: false }, list: { name: "Site" }, ...more,
});
let time: number;
let pages: object[][];
let status: number;
const asked: URL[] = [];
const fetchFake = vi.fn(async (url: string, init: RequestInit) => {
  asked.push(new URL(url));
  expect(init.headers).toEqual({ Authorization: "pk_test" });
  expect(init.method ?? "GET").toBe("GET");
  if (status !== 200) return Response.json({}, { status });
  if (url.endsWith("/team")) {
    return Response.json({ teams: [{ id: "1", members: [] }, { id: "2", members: [{ user: { id: 7, email: "Rita@empresa.example" } }] }] });
  }
  return Response.json({ tasks: pages[Number(new URL(url).searchParams.get("page"))] ?? [] });
});
const clickUp = () => createClickUp({ token: "pk_test", teamId: "2", fetch: fetchFake as unknown as typeof fetch, now: () => time });

beforeEach(() => {
  time = 0;
  status = 200;
  pages = [[raw("a")]];
  asked.length = 0;
});

describe("tasks from ClickUp", () => {
  it("are_the_open_ones_of_the_person_with_that_email", async () => {
    pages = [[
      raw("b", { status: { status: "em curso", type: "custom", orderindex: 1 }, due_date: "1000", url: "javascript:alert(1)", folder: { name: "hidden", hidden: true } }),
      raw("a"), raw("feita", { status: { status: "ok", type: "done" } }), raw("de outra pessoa", { assignees: [{ id: 8 }] }),
    ]];
    expect(await clickUp()("rita@empresa.example")).toEqual({
      more: false,
      tasks: [
        { id: "a", title: "Tarefa a", status: "to do", place: "Loja · Site", url: "https://app.clickup.com/t/a", due: null },
        { id: "b", title: "Tarefa b", status: "em curso", place: "Site", url: "https://app.clickup.com/t/b", due: 1000 },
      ],
    });
    expect(asked[1].pathname).toBe("/api/v2/team/2/task");
    expect(asked[1].searchParams.getAll("assignees[]")).toEqual(["7"]);
    expect(await clickUp()("ninguem@empresa.example")).toBeNull();
  });

  it("are_asked_for_once_a_minute_and_a_few_pages_at_most", async () => {
    pages = Array(9).fill(Array(100).fill(raw("a")));
    const tasksOf = clickUp();
    const [first] = await Promise.all([tasksOf("rita@empresa.example"), tasksOf("rita@empresa.example")]);
    expect(first).toMatchObject({ more: true });
    expect(asked).toHaveLength(4);
    time = 60_000;
    pages = [[raw("a")]];
    expect((await tasksOf("rita@empresa.example"))?.tasks).toHaveLength(1);
    expect(asked).toHaveLength(5);
  });

  it("say_when_the_key_stopped_working_and_try_again_later", async () => {
    const tasksOf = clickUp();
    status = 401;
    await expect(tasksOf("rita@empresa.example")).rejects.toMatchObject({ status: 502 });
    status = 200;
    expect((await tasksOf("rita@empresa.example"))?.tasks).toHaveLength(1);
  });

  it("are_only_seen_by_their_person_unless_the_team_shares_them", async () => {
    const see = async (shared: boolean | null) => {
      const tasksOf = vi.fn(async (email: string) => (email.startsWith("rita") ? { tasks: [], more: false } : null));
      const store = createMemoryStore();
      const building = createBuilding({ store, adminEmail: "ana@empresa.example", taskSource: shared === null ? null : { tasksOf, shared } });
      const [ana, rita] = await Promise.all(["ana", "rita"].map((name) => building.login({ email: `${name}@empresa.example`, name, subject: name })));
      const id = async (session: string) => (await building.view(session)).me.id;
      return [await building.tasks(rita, await id(rita)), await building.tasks(ana, await id(rita)), await building.tasks(ana, await id(ana))].map(({ state }) => state);
    };
    expect(await see(false)).toEqual(["ready", "private", "unknown"]);
    expect(await see(true)).toEqual(["ready", "ready", "unknown"]);
    expect(await see(null)).toEqual(["off", "off", "off"]);
  });
});

describe("the board", () => {
  it("joins_the_same_status_and_puts_the_most_urgent_first", () => {
    const task = (id: string, state: string, due: number | null): Task => ({ id, title: id, status: state, place: "", url: "", due });
    const columns = toColumns([task("a", "To do", null), task("b", "Em curso", 1), task("c", "to do", 5)]);
    expect(columns.map(({ status: name, tasks }) => [name, tasks.map(({ id }) => id)])).toEqual([["To do", ["c", "a"]], ["Em curso", ["b"]]]);
  });
});
