import { getItemBounds } from "@/features/retro-office/core/geometry";
import { getGymWorkoutLocations } from "@/features/retro-office/core/navigation";
import { explore, isWalkable, type WalkMap } from "@/features/retro-office/core/visitPaths";
import type {
  AgentVisit,
  FacingPoint,
  FurnitureItem,
  GymWorkoutLocation,
  RenderAgent,
  VisitPose,
} from "@/features/retro-office/core/types";

/** What clicking an object does for someone who is only visiting the office. */
export type CallAction = {
  kind: "call";
  pose: VisitPose;
  people: number;
  seconds: number;
  /** What the agents say when they get there, one line each. */
  lines: string[];
};
export type VisitorAction =
  | CallAction
  /** Shows who sits there. Away from any desk, a chair is just a chair. */
  | { kind: "desk"; elsewhere: CallAction }
  | { kind: "pingpong" }
  | { kind: "clock" }
  /** Opens something of the page around the office. */
  | { kind: "open"; panel: string }
  | { kind: "lamp" }
  | { kind: "door" };
export type VisitorObject = { label: string; hint: string; action: VisitorAction };
export type VisitorEvent =
  | { kind: "desk"; agentId: string | null }
  | { kind: "clock" }
  | { kind: "open"; panel: string }
  /** Not enough free agents for what was clicked. */
  | { kind: "busy"; needed: number };
/** Turns on clicking objects without giving access to the panels behind them. */
export type Visitor = {
  objects: Record<string, VisitorObject>;
  onEvent: (event: VisitorEvent) => void;
};

/** Longest an agent takes to get there before giving up. */
const TRAVEL_MS = 45_000;
const RINGS = [24, 44, 64, 90, 120];
const ANGLES = 16;
/** Room each agent needs for itself. */
const ELBOW_ROOM = 38;

type Point = { x: number; y: number };
type Bounds = { x: number; y: number; w: number; h: number };

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const contains = ({ x, y, w, h }: Bounds, point: Point) =>
  point.x >= x && point.x <= x + w && point.y >= y && point.y <= y + h;

/** Whether there is no wall between a place and the object. */
const reachesOver = (from: Point, target: Bounds, walls: Bounds[]) => {
  const centre = { x: target.x + target.w / 2, y: target.y + target.h / 2 };
  const steps = Math.ceil(distance(from, centre) / 3);
  for (let step = 0; step <= steps; step += 1) {
    const share = step / steps;
    const point = {
      x: from.x + (centre.x - from.x) * share,
      y: from.y + (centre.y - from.y) * share,
    };
    if (contains(target, point)) return true;
    if (walls.some((wall) => contains(wall, point))) return false;
  }
  return true;
};

type Spot = FacingPoint & Partial<Pick<GymWorkoutLocation, "workoutStyle">>;

/** Places to be at an object, the closest to it first. */
const spotsFor = (item: FurnitureItem, pose: VisitPose, furniture: FurnitureItem[], map: WalkMap): Spot[][] => {
  const bounds = getItemBounds(item);
  const centre = { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 };
  if (pose === "workout") return [getGymWorkoutLocations([item])];
  if (pose === "sit") {
    return [[{ ...centre, facing: ((item.facing ?? 0) * Math.PI) / 180 }]];
  }
  const walls = furniture.filter(({ type }) => type === "wall").map(getItemBounds);
  return RINGS.map((ring) =>
    Array.from({ length: ANGLES }, (_, index) => {
      const angle = (index / ANGLES) * Math.PI * 2;
      const x = centre.x + Math.cos(angle) * (bounds.w / 2 + ring);
      const y = centre.y + Math.sin(angle) * (bounds.h / 2 + ring);
      return { x, y, facing: Math.atan2(centre.x - x, centre.y - y) };
    }).filter((spot) => isWalkable(map, spot) && reachesOver(spot, bounds, walls)),
  );
};

export const isFreeForVisit = (agent: RenderAgent) =>
  !("role" in agent) && agent.status === "idle" && agent.pingPongUntil === undefined;

export type PlannedVisit = { agentId: string; visit: AgentVisit; path: Point[] };

/** Picks free agents, the closest first, and a place for each one around the object. */
export const planVisits = ({ item, action, agents, furniture, map, now }: {
  item: FurnitureItem;
  action: CallAction;
  agents: RenderAgent[];
  furniture: FurnitureItem[];
  map: WalkMap;
  now: number;
}): PlannedVisit[] => {
  const already = agents.filter(({ visit }) => visit?.uid === item._uid).length;
  const taken: Point[] = agents.flatMap(({ visit }) => (visit ? [visit] : []));
  const free = agents
    .filter((agent) => isFreeForVisit(agent) && agent.visit?.uid !== item._uid)
    .sort(
      (a, b) => Number(Boolean(a.visit)) - Number(Boolean(b.visit)) || distance(a, item) - distance(b, item),
    );
  const rings = spotsFor(item, action.pose, furniture, map);
  const planned: PlannedVisit[] = [];
  for (const agent of free) {
    if (already + planned.length >= action.people) break;
    const from = explore(map, agent);
    // On top of something, like a beanbag, only the way there matters.
    const onTop = action.pose === "sit" || action.pose === "workout";
    const spot = rings
      .map((ring) =>
        ring
          .filter((place) => taken.every((other) => distance(other, place) >= ELBOW_ROOM))
          .map((place) => ({ place, walk: onTop ? 0 : from.distanceTo(place) }))
          .filter((option): option is { place: Spot; walk: number } => option.walk !== null)
          .sort((a, b) => a.walk - b.walk)[0]?.place,
      )
      .find(Boolean);
    const path = spot ? from.pathTo(spot) : [];
    if (!spot || path.length === 0) continue;
    const line = action.lines[(already + planned.length) % Math.max(action.lines.length, 1)];
    planned.push({
      agentId: agent.id,
      path,
      visit: {
        uid: item._uid,
        pose: action.pose,
        x: spot.x,
        y: spot.y,
        facing: spot.facing,
        workoutStyle: spot.workoutStyle,
        line,
        arrived: false,
        stayMs: action.seconds * 1000,
        until: now + TRAVEL_MS,
      },
    });
    taken.push(spot);
  }
  return planned;
};

export const VISIT_STATE = {
  stand: "standing",
  sit: "sitting",
  dance: "dancing",
  workout: "working_out",
} as const satisfies Record<VisitPose, RenderAgent["state"]>;

/** Gives each agent a desk of its own, the same one every time, while there are desks. */
export const shareDesks = (agentIds: string[], deskCount: number): Record<string, number> =>
  Object.fromEntries([...agentIds].sort().slice(0, deskCount).map((id, index) => [id, index]));
