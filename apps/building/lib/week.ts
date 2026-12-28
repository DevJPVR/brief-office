/** One thing a person moved forward in a week. */
export type WeekItem = { project: string; text: string };
export type WeekPart = { id: string; name: string; items: WeekItem[] };
export type WeekView = {
  /** The Monday it starts on, as YYYY-MM-DD. */
  week: string;
  parts: WeekPart[];
  /** Projects the caller's own agents worked on, to start from. Nobody else sees them. */
  suggestions: string[];
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** The Monday of a moment's week. */
export const mondayOf = (time: number) => {
  const day = Math.floor(time / DAY_MS);
  // 1 January 1970 was a Thursday.
  return new Date((day - ((day + 3) % 7)) * DAY_MS).toISOString().slice(0, 10);
};

/** "Loja" and "Loja 2" are two sessions of the same project. */
export const projectNames = (names: string[]) => {
  const all = new Set(names);
  return [...new Set(names.map((name) => {
    const base = /^(.+) \d+$/.exec(name)?.[1];
    return base && all.has(base) ? base : name;
  }))].sort((a, b) => a.localeCompare(b, "pt"));
};

export type ProjectWeek = { project: string; lines: { name: string; text: string }[] };

/** The same project written by several people comes together, whatever the capitals. */
export const byProject = (parts: WeekPart[]): ProjectWeek[] => {
  const projects = new Map<string, ProjectWeek>();
  for (const { name, items } of parts) {
    for (const { project, text } of items) {
      const key = project.toLocaleLowerCase("pt");
      const entry = projects.get(key) ?? { project, lines: [] };
      entry.lines.push({ name, text });
      projects.set(key, entry);
    }
  }
  return [...projects.values()].sort((a, b) => a.project.localeCompare(b.project, "pt"));
};

/** What fits in a speech bubble: only the projects. Everything else is read beside it. */
export const spokenPart = ({ items }: WeekPart) => {
  const text = items.map(({ project }) => project).join(", ");
  return text.length > 36 ? `${text.slice(0, 35).trimEnd()}…` : text;
};

/** Ready to paste into a message or a document. */
export const weekAsText = (title: string, parts: WeekPart[]) =>
  [title, ...byProject(parts).map(({ project, lines }) => [project, ...lines.map(({ name, text }) => `- ${text} (${name})`)].join("\n"))].join("\n\n");
