import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { listMyAgents, shownName, type Choice, type Choices, type MyAgent } from "./choices";
import type { Presence } from "./presence";
import { BuildingError, entries, hasOnlyKeys, parse, stripName, type Fields } from "./records";
import type { Store } from "./store";
import { createTeam, type Help, type TaskSource } from "./team";

export { BuildingError };

/** What an agent did today, in numbers. Only there when its user chose to share it. */
export type Today = Record<(typeof TODAY_KEYS)[number], number>;
export type FloorAgent = {
  id: string;
  name: string;
  status: "working" | "idle";
  /** Stopped until its user answers. Only its user is told. */
  waiting?: true;
  today?: Today;
};
export type Floor = {
  id: string;
  name: string;
  online: boolean;
  agents: FloorAgent[];
  /** What the person says about themselves. */
  presence?: Presence;
  help?: Help;
  /** When its furniture last changed, if it ever did. */
  layoutAt?: number;
};
export type BuildingView = {
  me: { id: string; isAdmin: boolean };
  floors: Floor[];
  /** Only the caller's own, including the ones they removed. */
  myAgents: MyAgent[];
  /** People without access. Always empty for anyone but the admin. */
  blocked: { id: string; name: string }[];
};
/** A stretch of time in which an agent was working. */
export type Period = { name: string; since: number; until: number; ongoing: boolean };
/** Who the identity provider says is signing in. */
export type Identity = { email: string; name: string; subject: string };

const DAY_MS = 24 * 60 * 60 * 1000;
export const SESSION_SECONDS = 7 * 24 * 60 * 60;
export const HISTORY_DAYS = 90;
const CONNECT_SECONDS = 15 * 60;
const OFFLINE_AFTER_MS = 150_000;
const MAX_MEMBERS = 60;
const MAX_AGENTS = 20;
const MAX_DEVICES = 5;
const MAX_NAME = 40;
/** Leaves room for the number of a second session. */
const MAX_CHOSEN_NAME = 36;
const MAX_CHOICES = 100;
const TODAY_KEYS = ["tokens", "tasks", "files", "commands", "minutes"] as const;
const MAX_SESSIONS_PER_MEMBER = 5;

// One hash holds the present state, so showing the building costs one command:
//   member:<id>, blocked:<id>, session:<sha256>, device:<id>:<device>, report:<id>:<device>,
//   agents:<id> (names people gave their agents here, and the ones they removed)
// History is kept apart, in one hash per person and day that expires by itself.
const HASH = "building";

type Member = { email: string; name: string; subject: string; joinedAt: number };
type SessionRecord = { memberId: string; expiresAt: number };
type Device = { hash: string; pairedAt: number };
type ReportedAgent = FloorAgent & { since?: number };
type Report = { at: number; agents: ReportedAgent[] };

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const secret = () => randomBytes(16).toString("base64url");

const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);
const historyKey = (memberId: string, day: string) => `history:${memberId}:${day}`;

const parseToday = (value: unknown): Today | null => {
  if (!hasOnlyKeys(value, [...TODAY_KEYS])) return null;
  const valid = Object.values(value).every((entry) => Number.isSafeInteger(entry) && (entry as number) >= 0);
  return valid ? (value as Today) : null;
};

const parseAgents = (body: unknown): FloorAgent[] => {
  const invalid = () => new BuildingError(400, "Estado inválido.");
  if (!hasOnlyKeys(body, ["agents"]) || !Array.isArray(body.agents)) throw invalid();
  if (body.agents.length > MAX_AGENTS) throw invalid();
  const ids = new Set<string>();
  return body.agents.map((agent: unknown) => {
    const hasToday = typeof agent === "object" && agent !== null && "today" in agent;
    const isWaiting = typeof agent === "object" && agent !== null && "waiting" in agent;
    const optional = [...(hasToday ? ["today"] : []), ...(isWaiting ? ["waiting"] : [])];
    if (!hasOnlyKeys(agent, ["id", "name", "status", ...optional])) throw invalid();
    const today = hasToday ? parseToday(agent.today) : undefined;
    if (today === null) throw invalid();
    const { id, status } = agent;
    const name = typeof agent.name === "string" ? stripName(agent.name) : "";
    if (!name || name.length > MAX_NAME) throw invalid();
    if (typeof id !== "string" || !/^[a-z0-9]{8,32}$/.test(id) || ids.has(id)) throw invalid();
    if (status !== "working" && status !== "idle") throw invalid();
    if (isWaiting && (agent.waiting !== true || status !== "idle")) throw invalid();
    ids.add(id);
    return { id, name, status, ...(isWaiting ? { waiting: true as const } : {}), ...(today ? { today } : {}) };
  });
};

export function createBuilding({
  store,
  adminEmail,
  now = Date.now,
  taskSource,
}: {
  taskSource?: TaskSource | null;
  store: Store;
  adminEmail: string;
  now?: () => number;
}) {
  const isAdmin = (member: Member) => member.email === adminEmail.trim().toLowerCase();

  const authenticate = async (session: string) => {
    const fields = await store.hgetall(HASH);
    const record = session ? parse<SessionRecord>(fields[`session:${sha256(session)}`]) : null;
    const member = record && record.expiresAt > now() ? parse<Member>(fields[`member:${record.memberId}`]) : null;
    if (!record || !member) throw new BuildingError(401, "Precisas de entrar com a tua conta.");
    return { memberId: record.memberId, admin: isAdmin(member), fields };
  };

  /** Someone's own periods, newest first. */
  const periodsOf = async (memberId: string, fields: Fields, days: number): Promise<Period[]> => {
    const from = now() - days * DAY_MS;
    const saved = await Promise.all(lastDays(days).map((day) => store.hgetall(historyKey(memberId, day))));
    const closed = saved.flatMap((day) =>
      Object.values(day).map((text): Period => ({ ...JSON.parse(text), ongoing: false })),
    );
    const open = entries<Report>(fields, `report:${memberId}:`)
      .flatMap(({ value }) => openPeriods(value))
      .map(({ name, since, until, ongoing }): Period => ({ name, since, until, ongoing }));
    const choices = choicesOf(fields, memberId);
    return [...open, ...closed]
      .filter(({ since }) => since >= from)
      .map((period) => ({ ...period, name: shownName(period.name, choices) ?? period.name }))
      .sort((a, b) => b.since - a.since);
  };

  const team = createTeam({ store, hash: HASH, now, authenticate, periodsOf, taskSource });

  const requireAdmin = async (session: string) => {
    const auth = await authenticate(session);
    if (!auth.admin) throw new BuildingError(403, "Só a administração do prédio pode fazer isto.");
    return auth;
  };

  /** Periods still open in a report, counted up to its last sign of life. */
  const openPeriods = (report: Report | null): (Period & { agentId: string })[] => {
    if (!report) return [];
    const ongoing = now() - report.at <= OFFLINE_AFTER_MS;
    return report.agents.flatMap(({ id, name, since }) =>
      since === undefined ? [] : [{ agentId: id, name, since, until: ongoing ? now() : report.at, ongoing }],
    );
  };

  const saveHistory = async (memberId: string, deviceId: string, periods: (Period & { agentId: string })[]) => {
    const days = new Map<string, Fields>();
    for (const { agentId, name, since, until } of periods) {
      if (until <= since) continue;
      const day = dayOf(since);
      days.set(day, {
        ...days.get(day),
        [`${deviceId}:${agentId}:${since}`]: JSON.stringify({ name, since, until }),
      });
    }
    await Promise.all(
      [...days].map(async ([day, periodFields]) => {
        const key = historyKey(memberId, day);
        await store.hset(key, periodFields);
        await store.expireAt(key, Date.parse(day) + HISTORY_DAYS * DAY_MS);
      }),
    );
  };

  const choicesOf = (fields: Fields, memberId: string): Choices => parse<Choices>(fields[`agents:${memberId}`]) ?? {};

  const liveReports = (fields: Fields, memberId: string) =>
    entries<Report>(fields, `report:${memberId}:`).filter(({ value }) => now() - value.at <= OFFLINE_AFTER_MS);

  const myAgents = (fields: Fields, memberId: string) =>
    listMyAgents(
      liveReports(fields, memberId).map(({ value }) => value.agents.map(({ name }) => name)),
      choicesOf(fields, memberId),
    );

  const lastDays = (count: number) =>
    // One more than asked, because the first of them is only partly inside the range.
    Array.from({ length: count + 1 }, (_, index) => dayOf(now() - index * DAY_MS));

  const eraseMember = async (memberId: string, fields: Fields) => {
    const sessions = entries<SessionRecord>(fields, "session:").filter(({ value }) => value.memberId === memberId);
    const own = Object.keys(fields).filter((field) =>
      [`device:${memberId}:`, `report:${memberId}:`].some((prefix) => field.startsWith(prefix)),
    );
    // Access ends first, so nothing new can be written while history is deleted.
    await store.hdel(HASH, [`member:${memberId}`, `agents:${memberId}`, ...own, ...sessions.map(({ field }) => field)]);
    await team.erase(memberId, fields);
    await store.del(lastDays(HISTORY_DAYS).map((day) => historyKey(memberId, day)));
  };

  return {
    ...team.actions,

    /** Signs in someone the identity provider has already verified. */
    async login(identity: Identity): Promise<string> {
      const email = identity.email.trim().toLowerCase();
      const id = sha256(email).slice(0, 16);
      let fields = await store.hgetall(HASH);
      if (fields[`blocked:${id}`]) throw new BuildingError(403, "O teu acesso ao prédio foi retirado.");
      let member = parse<Member>(fields[`member:${id}`]);
      if (member && member.subject !== identity.subject) {
        // The address now belongs to another person, who must not see the old data.
        await eraseMember(id, fields);
        fields = await store.hgetall(HASH);
        member = null;
      }
      if (!member && entries(fields, "member:").length >= MAX_MEMBERS) {
        throw new BuildingError(409, "O prédio está cheio.");
      }
      const name = stripName(identity.name).slice(0, MAX_NAME).trim() || email.split("@")[0].slice(0, MAX_NAME);
      const saved: Member = { email, name, subject: identity.subject, joinedAt: member?.joinedAt ?? now() };
      const session = secret();
      const record: SessionRecord = { memberId: id, expiresAt: now() + SESSION_SECONDS * 1000 };
      await store.hset(HASH, {
        [`member:${id}`]: JSON.stringify(saved),
        [`session:${sha256(session)}`]: JSON.stringify(record),
      });
      const sessions = entries<SessionRecord>(fields, "session:");
      const expired = sessions.filter(({ value }) => value.expiresAt <= now());
      const surplus = sessions
        .filter(({ value }) => value.memberId === id && value.expiresAt > now())
        .sort((a, b) => b.value.expiresAt - a.value.expiresAt)
        .slice(MAX_SESSIONS_PER_MEMBER - 1);
      await store.hdel(HASH, [...expired, ...surplus].map(({ field }) => field));
      return session;
    },

    async logout(session: string): Promise<void> {
      await store.hdel(HASH, [`session:${sha256(session)}`]);
    },

    async view(session: string): Promise<BuildingView> {
      const { memberId, admin, fields } = await authenticate(session);
      const floors = entries<Member>(fields, "member:")
        .sort((a, b) => a.value.joinedAt - b.value.joinedAt || a.value.name.localeCompare(b.value.name))
        .map(({ id, value }): Floor => {
          const live = liveReports(fields, id);
          const choices = choicesOf(fields, id);
          const agents = live.flatMap(({ id: deviceId, value: report }) =>
            report.agents.flatMap((agent) => {
              const name = shownName(agent.name, choices);
              if (name === null) return [];
              const { status, today } = agent;
              const waiting = agent.waiting && id === memberId ? { waiting: true as const } : {};
              return [{ id: `${deviceId}-${agent.id}`, name, status, ...waiting, ...(today ? { today } : {}) }];
            }),
          );
          const presence = team.presenceOf(fields, id);
          const help = team.helpOf(fields, id);
          const layoutAt = team.layoutAt(fields, id);
          return {
            id,
            name: value.name,
            online: live.length > 0,
            agents,
            ...(presence ? { presence } : {}),
            ...(help ? { help } : {}),
            ...(layoutAt ? { layoutAt } : {}),
          };
        });
      const blocked = admin
        ? entries<{ name: string }>(fields, "blocked:").map(({ id, value }) => ({ id, name: value.name }))
        : [];
      return { me: { id: memberId, isAdmin: admin }, floors, myAgents: myAgents(fields, memberId), blocked };
    },

    /** People only ever change their own agents. */
    async changeAgent(session: string, change: Record<string, unknown>): Promise<void> {
      const { memberId, fields } = await authenticate(session);
      const { project } = change;
      if (typeof project !== "string" || !myAgents(fields, memberId).some((agent) => agent.project === project)) {
        throw new BuildingError(404, "Esse agente já não está ligado.");
      }
      let choice: Choice | null = null;
      if (hasOnlyKeys(change, ["project", "hidden"]) && typeof change.hidden === "boolean") {
        if (change.hidden) choice = { hidden: true };
      } else if (hasOnlyKeys(change, ["project", "name"]) && typeof change.name === "string") {
        const name = stripName(change.name);
        if (!name || name.length > MAX_CHOSEN_NAME) {
          throw new BuildingError(400, `O nome tem de ter entre 1 e ${MAX_CHOSEN_NAME} letras.`);
        }
        if (name !== project) choice = { name };
      } else {
        throw new BuildingError(400, "Pedido inválido.");
      }
      const others = Object.entries(choicesOf(fields, memberId)).filter(([key]) => key !== project);
      if (choice && others.length >= MAX_CHOICES) {
        throw new BuildingError(409, "Já alteraste demasiados agentes. Repõe algum primeiro.");
      }
      const choices: Choices = Object.fromEntries(choice ? [...others, [project, choice]] : others);
      await store.hset(HASH, { [`agents:${memberId}`]: JSON.stringify(choices) });
    },

    /** Only ever the caller's own history: there is no way to ask for someone else's. */
    async history(session: string, days: number): Promise<Period[]> {
      const { memberId, fields } = await authenticate(session);
      if (!Number.isInteger(days) || days < 1 || days > HISTORY_DAYS) {
        throw new BuildingError(400, "Intervalo inválido.");
      }
      return periodsOf(memberId, fields, days);
    },

    /** People delete their own account; the admin takes away someone's access. */
    async removeMember(session: string, id: string): Promise<void> {
      const { memberId, admin, fields } = await authenticate(session);
      if (id !== memberId && !admin) {
        throw new BuildingError(403, "Só a administração do prédio pode fazer isto.");
      }
      const member = parse<Member>(fields[`member:${id}`]);
      if (!member) throw new BuildingError(404, "Essa pessoa já não está no prédio.");
      if (id !== memberId) await store.hset(HASH, { [`blocked:${id}`]: JSON.stringify({ name: member.name }) });
      await eraseMember(id, fields);
    },

    async restoreAccess(session: string, id: string): Promise<void> {
      await requireAdmin(session);
      await store.hdel(HASH, [`blocked:${id}`]);
    },

    async createConnectCode(session: string): Promise<string> {
      const { memberId } = await authenticate(session);
      const code = secret();
      await store.put(`connect:${sha256(code)}`, memberId, CONNECT_SECONDS);
      return code;
    },

    /** With the key this computer had before, the new connection takes its place. */
    async claimConnectCode(code: unknown, previousToken = ""): Promise<string> {
      const memberId = typeof code === "string" && code ? await store.take(`connect:${sha256(code)}`) : null;
      const fields = memberId ? await store.hgetall(HASH) : {};
      if (!memberId || !fields[`member:${memberId}`]) {
        throw new BuildingError(410, "Este código já foi usado ou expirou. Cria outro no site.");
      }
      const leave = async (owner: string, id: string) => {
        await saveHistory(owner, id, openPeriods(parse<Report>(fields[`report:${owner}:${id}`])));
        const gone = [`device:${owner}:${id}`, `report:${owner}:${id}`];
        for (const field of gone) delete fields[field];
        await store.hdel(HASH, gone);
      };
      const [oldMember, oldDevice, oldKey] = previousToken.split(".");
      const old = parse<Device>(fields[`device:${oldMember}:${oldDevice}`]);
      if (oldKey && old && timingSafeEqual(Buffer.from(old.hash), Buffer.from(sha256(oldKey)))) {
        await leave(oldMember, oldDevice);
      }
      const lastSign = ({ id, value }: { id: string; value: Device }) =>
        parse<Report>(fields[`report:${memberId}:${id}`])?.at ?? value.pairedAt;
      const replaced = entries<Device>(fields, `device:${memberId}:`)
        .sort((a, b) => lastSign(b) - lastSign(a))
        .slice(MAX_DEVICES - 1);
      for (const { id } of replaced) await leave(memberId, id);
      const deviceId = randomBytes(6).toString("hex");
      const key = secret();
      const device: Device = { hash: sha256(key), pairedAt: now() };
      await store.hset(HASH, { [`device:${memberId}:${deviceId}`]: JSON.stringify(device) });
      return `${memberId}.${deviceId}.${key}`;
    },

    async report(token: string, body: unknown): Promise<void> {
      const [memberId, deviceId, key] = token.split(".");
      const reportField = `report:${memberId}:${deviceId}`;
      const [savedDevice, savedReport, savedChoices] = key
        ? await store.hmget(HASH, [`device:${memberId}:${deviceId}`, reportField, `agents:${memberId}`])
        : [];
      const device = parse<Device>(savedDevice);
      if (!device || !timingSafeEqual(Buffer.from(device.hash), Buffer.from(sha256(key)))) {
        throw new BuildingError(401, "Esta ligação foi terminada.");
      }
      const choices = parse<Choices>(savedChoices) ?? {};
      const previous = new Map(openPeriods(parse<Report>(savedReport)).map((period) => [period.agentId, period]));
      const agents = parseAgents(body).map((agent): ReportedAgent => {
        // Removed agents leave no history from then on.
        if (agent.status !== "working" || shownName(agent.name, choices) === null) return agent;
        const period = previous.get(agent.id);
        const continues = period?.ongoing && period.name === agent.name;
        if (continues) previous.delete(agent.id);
        return { ...agent, since: continues ? period.since : now() };
      });
      await saveHistory(memberId, deviceId, [...previous.values()]);
      await store.hset(HASH, { [reportField]: JSON.stringify({ at: now(), agents } satisfies Report) });
    },
  };
}

export type Building = ReturnType<typeof createBuilding>;
