import { presenceLine } from "./presence";
import type { BuildingView, Floor } from "./service";

/** The shared place at the top of the building. */
export const ROOFTOP = "cobertura";
/** A building with few people still looks like a building. */
const MIN_FLOORS = 7;

export type Level = {
  /** Null for a floor nobody has yet. */
  id: string | null;
  number: number;
  name: string;
  status: string;
  /** What the person says they are doing. */
  presence: string;
  needsHelp: boolean;
  lit: boolean;
  mine: boolean;
  agents: Floor["agents"];
};

export const floorStatus = ({ online, agents, presence }: Pick<Floor, "online" | "agents" | "presence">) => {
  if (!online) return presence ? "sem agentes ligados" : "desligado";
  if (agents.length === 0) return "sem agentes";
  const working = agents.filter((agent) => agent.status === "working").length;
  const total = `${agents.length} ${agents.length === 1 ? "agente" : "agentes"}`;
  const waiting = agents.filter((agent) => agent.waiting).length;
  if (waiting > 0) return `${total} · ${waiting} à tua espera`;
  return working > 0 ? `${total} · ${working} a trabalhar` : `${total} · ${agents.length === 1 ? "parado" : "parados"}`;
};

export const rooftopStatus = (floors: Floor[]) => {
  const total = floors.reduce((sum, floor) => sum + floor.agents.length, 0);
  return `${total} ${total === 1 ? "agente" : "agentes"} de todos os andares`;
};

/** The building from the ground up: one floor per person, free floors, and the shared rooftop. */
export const buildLevels = ({ me, floors }: Pick<BuildingView, "me" | "floors">): Level[] => {
  const levels: Level[] = floors.map((floor, index) => ({
    id: floor.id,
    number: index + 1,
    name: floor.name,
    status: floorStatus(floor),
    presence: floor.presence ? presenceLine(floor.presence) : "",
    needsHelp: floor.help !== undefined,
    lit: floor.online,
    mine: floor.id === me.id,
    agents: floor.online ? floor.agents : [],
  }));
  const add = (level: Pick<Level, "id" | "name" | "status" | "lit">) =>
    levels.push({ ...level, number: levels.length + 1, presence: "", needsHelp: false, mine: false, agents: [] });
  while (levels.length < MIN_FLOORS) add({ id: null, name: "Andar livre", status: "", lit: false });
  add({ id: ROOFTOP, name: "Cobertura", status: rooftopStatus(floors), lit: true });
  return levels;
};
