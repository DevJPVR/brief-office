/**
 * What people decided in the building about their own agents. Choices are kept by the
 * name the connector sends for a project, because it stays the same after a restart.
 */
export type Choice = { name: string } | { hidden: true };
export type Choices = Record<string, Choice>;
/** One of the caller's own projects, as shown in the panel that manages them. */
export type MyAgent = { project: string; name: string; hidden: boolean; open: boolean };

const choiceFor = (choices: Choices, project: string) => (Object.hasOwn(choices, project) ? choices[project] : null);

/** More sessions of one project arrive as "Loja", "Loja 2", "Loja 3". */
const splitName = (reported: string, isProject: (name: string) => boolean) => {
  const [, base, number] = /^(.+) (\d+)$/.exec(reported) ?? [];
  return base && !isProject(reported) && isProject(base)
    ? { project: base, suffix: ` ${number}` }
    : { project: reported, suffix: "" };
};

/** The name to show, or null when the agent was removed from the building. */
export const shownName = (reported: string, choices: Choices): string | null => {
  const { project, suffix } = splitName(reported, (name) => choiceFor(choices, name) !== null);
  const choice = choiceFor(choices, project);
  if (!choice) return reported;
  return "hidden" in choice ? null : choice.name + suffix;
};

/** @param reports The names each connected computer is sending now. */
export const listMyAgents = (reports: string[][], choices: Choices): MyAgent[] => {
  const open = new Set(
    reports.flatMap((names) =>
      names.map((reported) => {
        const chosen = choiceFor(choices, reported) !== null;
        return chosen
          ? reported
          : splitName(reported, (name) => name !== reported && (names.includes(name) || choiceFor(choices, name) !== null)).project;
      }),
    ),
  );
  return [...new Set([...open, ...Object.keys(choices)])]
    .map((project) => {
      const choice = choiceFor(choices, project);
      return {
        project,
        name: choice && "name" in choice ? choice.name : project,
        hidden: choice !== null && "hidden" in choice,
        open: open.has(project),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "pt"));
};
