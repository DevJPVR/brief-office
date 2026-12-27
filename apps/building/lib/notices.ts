import type { BuildingView } from "./service";

/** Something worth telling a person who is not looking at the building. */
export type Notice = { tag: string; title: string; body: string; /** What opens with it, instead of the floor. */ panel?: "help" };

const ownAgents = ({ me, floors }: BuildingView) => floors.find(({ id }) => id === me.id)?.agents ?? [];

/** What changed for the person between two looks at the building. */
export const noticesBetween = (previous: BuildingView, next: BuildingView): Notice[] => {
  if (previous.me.id !== next.me.id) return [];
  const before = new Map(ownAgents(previous).map((agent) => [agent.id, agent]));
  const agents = ownAgents(next).flatMap((agent): Notice[] => {
    const old = before.get(agent.id);
    if (!old) return [];
    const tag = `agent-${agent.id}`;
    if (agent.waiting && !old.waiting) {
      return [{ tag, title: `${agent.name} está à tua espera`, body: "Precisa de uma resposta para continuar." }];
    }
    if (old.status === "working" && agent.status === "idle" && !agent.waiting) {
      return [{ tag, title: `${agent.name} terminou`, body: "Já podes ver o resultado." }];
    }
    return [];
  });
  const helpBefore = new Map(previous.floors.map(({ id, help }) => [id, help]));
  const help = next.floors.flatMap(({ id, name, help: request }): Notice[] => {
    if (!request) return [];
    const old = helpBefore.get(id);
    const isNew = old?.at !== request.at;
    if (id !== next.me.id) return isNew ? [{ tag: `help-${id}`, title: `${name} precisa de ajuda`, body: request.text, panel: "help" }] : [];
    const known = isNew ? [] : (old?.helpers ?? []);
    return request.helpers
      .filter((helper) => !known.some((other) => other.id === helper.id))
      .map((helper) => ({ tag: `helper-${helper.id}`, title: `${helper.name} vai ajudar-te`, body: request.text, panel: "help" }));
  });
  return [...agents, ...help];
};
