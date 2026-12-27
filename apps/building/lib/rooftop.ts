/** What happens on the rooftop: which activities exist and who is at each one. No drawing here. */

export type Pose = "sit" | "swim" | "shoot" | "rally" | "dance" | "stand" | "look" | "stretch" | "play" | "work";
type Point = [x: number, z: number];
export type Station = {
  id: string;
  label: string;
  /** Middle of the activity. The walkway runs along z = 0, between the two rows. */
  at: Point;
  pose: Pose;
  /** Where each agent stands, and the point it faces, both measured from the middle. */
  spots: Point[];
  facing: Point;
};

export const STATIONS: Station[] = [
  { id: "piscina", label: "Piscina", at: [-14, -6], pose: "swim", facing: [0, 6], spots: [[-1.8, -1], [1.7, -1], [-1.7, 1], [1.8, 1]] },
  { id: "bar", label: "Bar", at: [-7.4, -6], pose: "stand", facing: [0, -2], spots: [[-1.6, 0.9], [-0.5, 0.9], [0.6, 0.9], [1.7, 0.9]] },
  { id: "cinema", label: "Ecrã gigante", at: [0.4, -5], pose: "sit", facing: [0, -30], spots: [[-3, 0], [-1, 0], [1, 0], [3, 0], [-3, 1.7], [-1, 1.7], [1, 1.7], [3, 1.7]] },
  { id: "danca", label: "Pista de dança", at: [8.4, -5.6], pose: "dance", facing: [0, -3], spots: [[-1.4, -0.7], [0, -0.7], [1.4, -0.7], [-1.4, 0.9], [0, 0.9], [1.4, 0.9]] },
  { id: "arcada", label: "Arcada", at: [14.4, -6.2], pose: "play", facing: [0, -9], spots: [[-1.3, 0.7], [0, 0.7], [1.3, 0.7]] },
  { id: "basquete", label: "Basquetebol", at: [-13.6, 5.6], pose: "shoot", facing: [-3, 0], spots: [[1.2, -1.4], [2, 0], [1.2, 1.4]] },
  { id: "pingue", label: "Pingue-pongue", at: [-7, 5.4], pose: "rally", facing: [0, 0], spots: [[-1.9, 0], [1.9, 0]] },
  { id: "trabalho", label: "Mesa de trabalho", at: [0, 5.4], pose: "work", facing: [0, 0], spots: [[-2.4, -1.2], [-0.8, -1.2], [0.8, -1.2], [2.4, -1.2], [-2.4, 1.2], [-0.8, 1.2], [0.8, 1.2], [2.4, 1.2]] },
  { id: "fogueira", label: "Fogueira", at: [6.6, 5.4], pose: "sit", facing: [0, 0], spots: [[-1.8, 0], [-1.1, -1.5], [1.1, -1.5], [1.8, 0], [0, 1.8]] },
  { id: "ioga", label: "Ioga", at: [11.6, 5.4], pose: "stretch", facing: [0, 30], spots: [[-0.9, -1], [0.9, -1], [-0.9, 1.2], [0.9, 1.2]] },
  { id: "telescopio", label: "Telescópio", at: [15.6, 5.8], pose: "look", facing: [0, 9], spots: [[0, -0.9]] },
];

/** Everyone always fits: no agent is ever left without a place. */
export const ROOFTOP_CAPACITY = STATIONS.reduce((total, { spots }) => total + spots.length, 0);

const SPEED = 2.4;
/** Seconds from one end of the rooftop to the other, with some room. */
const LONGEST_WALK = 18;
/** How long a group called together stays, at least. */
const GATHERING = 32;
const WORK = STATIONS.findIndex(({ id }) => id === "trabalho");

export type Walker = {
  key: string;
  working: boolean;
  station: number;
  spot: number;
  x: number;
  z: number;
  /** Direction it faces, in radians around the vertical axis. */
  turn: number;
  path: Point[];
  /** When it goes somewhere else. */
  until: number;
  /** Own line on the walkway, so agents do not walk through each other as much. */
  lane: number;
};

const placeOf = ({ station, spot }: Pick<Walker, "station" | "spot">): Point => {
  const { at, spots } = STATIONS[station];
  return [at[0] + spots[spot][0], at[1] + spots[spot][1]];
};
const facingOf = (walker: Walker) => {
  const { at, facing } = STATIONS[walker.station];
  return Math.atan2(at[0] + facing[0] - walker.x, at[1] + facing[1] - walker.z);
};

export const createRooftop = (random: () => number = Math.random) => {
  const walkers = new Map<string, Walker>();

  const freeSpots = (station: number) => {
    const taken = new Set([...walkers.values()].filter((walker) => walker.station === station).map(({ spot }) => spot));
    return STATIONS[station].spots.map((_, index) => index).filter((index) => !taken.has(index));
  };
  const stay = () => 14 + random() * 22;
  /** People who are working often pick the table; everyone else keeps to the fun. */
  const choose = (working: boolean, current = -1) => {
    if (working && current !== WORK && random() < 0.4 && freeSpots(WORK).length > 0) return WORK;
    const open = STATIONS.map((_, index) => index).filter((index) => index !== current && freeSpots(index).length > 0);
    const fun = open.filter((index) => index !== WORK);
    const from = fun.length > 0 ? fun : open;
    return from.length > 0 ? from[Math.floor(random() * from.length)] : current;
  };
  const send = (walker: Walker, station: number, now: number) => {
    const free = freeSpots(station);
    if (free.length === 0) return false;
    const leaving = STATIONS[walker.station].at[0];
    walker.station = station;
    walker.spot = free[0];
    // Out to the walkway, along it, and in again, instead of across the pool.
    walker.path = [[leaving, walker.lane], [STATIONS[station].at[0], walker.lane], placeOf(walker)];
    walker.until = now + stay() + LONGEST_WALK;
    return true;
  };
  const settle = (walker: Walker) => {
    [walker.x, walker.z] = placeOf(walker);
    walker.path = [];
    walker.turn = facingOf(walker);
  };

  return {
    walkers,
    /** Adds, updates and removes agents. New ones are already enjoying something. */
    sync(agents: { key: string; working: boolean }[], now: number) {
      const present = agents.slice(0, ROOFTOP_CAPACITY);
      const keys = new Set(present.map(({ key }) => key));
      for (const key of walkers.keys()) if (!keys.has(key)) walkers.delete(key);
      for (const { key, working } of present) {
        const known = walkers.get(key);
        if (known) {
          known.working = working;
          continue;
        }
        const station = choose(working);
        const walker: Walker = {
          key, working, station, spot: freeSpots(station)[0], x: 0, z: 0, turn: 0, path: [],
          until: now + stay(), lane: random() * 2.2 - 1.1,
        };
        walkers.set(key, walker);
        settle(walker);
      }
    },
    step(now: number, delta: number) {
      for (const walker of walkers.values()) {
        if (walker.path.length === 0) {
          if (now >= walker.until && !send(walker, choose(walker.working, walker.station), now)) walker.until = now + stay();
          continue;
        }
        let left = SPEED * Math.min(delta, 0.1);
        while (left > 0 && walker.path.length > 0) {
          const [x, z] = walker.path[0];
          const distance = Math.hypot(x - walker.x, z - walker.z);
          if (distance <= left) {
            [walker.x, walker.z] = [x, z];
            walker.path.shift();
            left -= distance;
          } else {
            walker.turn = Math.atan2(x - walker.x, z - walker.z);
            walker.x += ((x - walker.x) / distance) * left;
            walker.z += ((z - walker.z) / distance) * left;
            left = 0;
          }
        }
        if (walker.path.length === 0) walker.turn = facingOf(walker);
      }
    },
    /** Calls agents to an activity until it is full, those not working first. */
    call(id: string, now: number, immediately = false) {
      const station = STATIONS.findIndex((entry) => entry.id === id);
      if (station < 0) return 0;
      // Those already there wait for the others.
      for (const walker of walkers.values()) {
        if (walker.station === station) walker.until = Math.max(walker.until, now + GATHERING);
      }
      const candidates = [...walkers.values()]
        .filter((walker) => walker.station !== station)
        .sort((a, b) => Number(a.working) - Number(b.working) || a.key.localeCompare(b.key));
      let called = 0;
      for (const walker of candidates) {
        if (!send(walker, station, now)) break;
        if (immediately) settle(walker);
        called += 1;
      }
      return called;
    },
    /** One agent goes to where another one is, if there is room. */
    join(key: string, host: string, now: number) {
      const walker = walkers.get(key);
      const other = walkers.get(host);
      if (!walker || !other || walker.station === other.station || !send(walker, other.station, now)) return false;
      other.until = Math.max(other.until, now + GATHERING);
      return true;
    },
    /** Agents already at an activity, not the ones on their way. */
    here: (id: string) =>
      [...walkers.values()].filter(({ station, path }) => STATIONS[station].id === id && path.length === 0),
  };
};
export type Rooftop = ReturnType<typeof createRooftop>;
