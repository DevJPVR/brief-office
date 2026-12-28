/** A ClickUp task, with only what the board shows. */
export type Task = {
  id: string;
  title: string;
  status: string;
  /** Where it is: the folder and the list. */
  place: string;
  url: string;
  due: number | null;
};
export type TasksView =
  | { state: "ready"; tasks: Task[]; more: boolean }
  /** The building has no ClickUp key. */
  | { state: "off" }
  /** Nobody in ClickUp has this person's email. */
  | { state: "unknown" }
  /** Only the person sees them. */
  | { state: "private" };

export type Column = { status: string; tasks: Task[] };

/** One column for each status, in the order ClickUp has them, the most urgent task first. */
export const toColumns = (tasks: Task[]): Column[] => {
  const columns = new Map<string, Column>();
  for (const task of tasks) {
    const key = task.status.toLocaleLowerCase("pt");
    const column = columns.get(key) ?? { status: task.status, tasks: [] };
    column.tasks.push(task);
    columns.set(key, column);
  }
  for (const column of columns.values()) column.tasks.sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity) || a.title.localeCompare(b.title, "pt"));
  return [...columns.values()];
};
