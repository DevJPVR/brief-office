import type { BuildingView, Floor } from "./service";

export const ATRIUM = "atrio";
/** A building with few people still looks like a building. */
const MIN_FLOORS = 7;

export type Level = {
  /** Null for a floor nobody has yet. */
  id: string | null;
  number: number;
  name: string;
  status: string;
  lit: boolean;
  mine: boolean;
  agents: Floor["agents"];
};

export const floorStatus = ({ online, agents }: Pick<Floor, "online" | "agents">) => {
  if (!online) return "desligado";
  if (agents.length === 0) return "sem agentes";
  const working = agents.filter((agent) => agent.status === "working").length;
  const total = `${agents.length} ${agents.length === 1 ? "agente" : "agentes"}`;
  return working > 0 ? `${total} · ${working} a trabalhar` : `${total} · ${agents.length === 1 ? "parado" : "parados"}`;
};

export const atriumStatus = (floors: Floor[]) => {
  const total = floors.reduce((sum, floor) => sum + floor.agents.length, 0);
  return `${total} ${total === 1 ? "agente" : "agentes"} de todos os andares`;
};

/** The building from the ground up: the atrium, one floor per person, then free floors. */
export const buildLevels = ({ me, floors }: Pick<BuildingView, "me" | "floors">): Level[] => {
  const levels: Level[] = [
    { id: ATRIUM, number: 0, name: "Átrio", status: atriumStatus(floors), lit: true, mine: false, agents: [] },
    ...floors.map((floor, index) => ({
      id: floor.id,
      number: index + 1,
      name: floor.name,
      status: floorStatus(floor),
      lit: floor.online,
      mine: floor.id === me.id,
      agents: floor.online ? floor.agents : [],
    })),
  ];
  while (levels.length <= MIN_FLOORS) {
    levels.push({ id: null, number: levels.length, name: "Andar livre", status: "", lit: false, mine: false, agents: [] });
  }
  return levels;
};
