import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Store } from "./store";

export type FloorAgent = { id: string; name: string; status: "working" | "idle" };
export type Floor = {
  id: string;
  name: string;
  isOwner: boolean;
  online: boolean;
  agents: FloorAgent[];
};
export type BuildingView = { me: { id: string; isOwner: boolean }; floors: Floor[] };

export class BuildingError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const SESSION_SECONDS = 90 * 24 * 60 * 60;
const INVITE_SECONDS = 24 * 60 * 60;
const CONNECT_SECONDS = 15 * 60;
const OFFLINE_AFTER_MS = 150_000;
const MAX_MEMBERS = 12;
const MAX_AGENTS = 20;
const MAX_NAME = 40;
const MAX_SESSIONS_PER_MEMBER = 5;
const MIN_OWNER_KEY = 32;
const OWNER_ID = "owner";

// One hash holds the whole building, so showing it costs a single command:
// member:<id>, session:<sha256>, device:<id> and report:<id>.
const HASH = "building";

type Member = { name: string; joinedAt: number };
type SessionRecord = { memberId: string; expiresAt: number };
type Fields = Record<string, string>;

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const secret = () => randomBytes(16).toString("base64url");
const matches = (a: string, b: string) => timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));

const cleanName = (value: unknown): string => {
  // Drops control and invisible characters.
  const name = typeof value === "string" ? value.replace(/\p{C}/gu, "").trim() : "";
  if (!name) throw new BuildingError(400, "Escreve um nome.");
  if (name.length > MAX_NAME) throw new BuildingError(400, `O nome pode ter até ${MAX_NAME} caracteres.`);
  return name;
};

const hasOnlyKeys = (value: unknown, keys: string[]): value is Record<string, unknown> =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  Object.keys(value).length === keys.length &&
  keys.every((key) => key in value);

const parseReport = (body: unknown): FloorAgent[] => {
  const invalid = () => new BuildingError(400, "Estado inválido.");
  if (!hasOnlyKeys(body, ["agents"]) || !Array.isArray(body.agents)) throw invalid();
  if (body.agents.length > MAX_AGENTS) throw invalid();
  const ids = new Set<string>();
  return body.agents.map((agent: unknown) => {
    if (!hasOnlyKeys(agent, ["id", "name", "status"])) throw invalid();
    const { id, status } = agent;
    if (typeof id !== "string" || !/^[a-z0-9]{8,32}$/.test(id) || ids.has(id)) throw invalid();
    if (status !== "working" && status !== "idle") throw invalid();
    ids.add(id);
    return { id, name: cleanName(agent.name), status };
  });
};

const memberIds = (fields: Fields) =>
  Object.keys(fields)
    .filter((field) => field.startsWith("member:"))
    .map((field) => field.slice("member:".length));

const sessionsOf = (fields: Fields) =>
  Object.entries(fields)
    .filter(([field]) => field.startsWith("session:"))
    .map(([field, value]) => ({ field, ...(JSON.parse(value) as SessionRecord) }));

export function createBuilding({
  store,
  ownerKey,
  now = Date.now,
}: {
  store: Store;
  ownerKey: string;
  now?: () => number;
}) {
  const authenticate = async (session: string) => {
    const fields = await store.hgetall(HASH);
    const record = session ? fields[`session:${sha256(session)}`] : undefined;
    const parsed = record ? (JSON.parse(record) as SessionRecord) : null;
    if (!parsed || parsed.expiresAt <= now() || !fields[`member:${parsed.memberId}`]) {
      throw new BuildingError(401, "Precisas de um convite para entrar.");
    }
    return { memberId: parsed.memberId, isOwner: parsed.memberId === OWNER_ID, fields };
  };

  const authenticateOwner = async (session: string) => {
    const auth = await authenticate(session);
    if (!auth.isOwner) throw new BuildingError(403, "Só o dono do prédio pode fazer isto.");
    return auth;
  };

  const startSession = async (memberId: string, fields: Fields, extra: Fields = {}) => {
    const session = secret();
    const record: SessionRecord = { memberId, expiresAt: now() + SESSION_SECONDS * 1000 };
    await store.hset(HASH, { ...extra, [`session:${sha256(session)}`]: JSON.stringify(record) });
    const sessions = sessionsOf(fields);
    const expired = sessions.filter((entry) => entry.expiresAt <= now());
    const surplus = sessions
      .filter((entry) => entry.memberId === memberId && entry.expiresAt > now())
      .sort((a, b) => b.expiresAt - a.expiresAt)
      .slice(MAX_SESSIONS_PER_MEMBER - 1);
    await store.hdel(HASH, [...expired, ...surplus].map((entry) => entry.field));
    return session;
  };

  const newMember = (name: string): string =>
    JSON.stringify({ name, joinedAt: now() } satisfies Member);

  return {
    async ownerLogin(key: unknown, name: unknown): Promise<string> {
      if (ownerKey.length < MIN_OWNER_KEY) throw new BuildingError(500, "O prédio ainda não está configurado.");
      if (typeof key !== "string" || !matches(key, ownerKey)) {
        throw new BuildingError(401, "Chave de dono errada.");
      }
      const fields = await store.hgetall(HASH);
      const field = `member:${OWNER_ID}`;
      return startSession(OWNER_ID, fields, fields[field] ? {} : { [field]: newMember(cleanName(name)) });
    },

    /** With `memberId`, the link lets that member back in instead of adding someone. */
    async createInvite(session: string, memberId?: unknown): Promise<string> {
      const { fields } = await authenticateOwner(session);
      if (memberId !== undefined && (typeof memberId !== "string" || !fields[`member:${memberId}`])) {
        throw new BuildingError(404, "Essa pessoa já não está no prédio.");
      }
      const code = secret();
      await store.put(`invite:${sha256(code)}`, JSON.stringify({ memberId: memberId ?? null }), INVITE_SECONDS);
      return code;
    },

    async join(code: unknown, name?: unknown): Promise<string> {
      const spent = () => new BuildingError(410, "Este convite já foi usado ou expirou. Pede outro.");
      if (typeof code !== "string" || !code) throw spent();
      const key = `invite:${sha256(code)}`;
      const [invite, fields] = await Promise.all([store.peek(key), store.hgetall(HASH)]);
      if (!invite) throw spent();
      const { memberId } = JSON.parse(invite) as { memberId: string | null };
      if (memberId) {
        if (!(await store.take(key)) || !fields[`member:${memberId}`]) throw spent();
        return startSession(memberId, fields);
      }
      // Checked before the invite is spent, so the guest can correct and retry.
      const member = newMember(cleanName(name));
      if (memberIds(fields).length >= MAX_MEMBERS) throw new BuildingError(409, "O prédio está cheio.");
      if (!(await store.take(key))) throw spent();
      const id = randomBytes(8).toString("hex");
      return startSession(id, fields, { [`member:${id}`]: member });
    },

    async view(session: string): Promise<BuildingView> {
      const { memberId, isOwner, fields } = await authenticate(session);
      const floors = memberIds(fields)
        .map((id) => {
          const { name, joinedAt } = JSON.parse(fields[`member:${id}`]) as Member;
          const saved = fields[`report:${id}`];
          const report = saved ? (JSON.parse(saved) as { at: number; agents: FloorAgent[] }) : null;
          const online = report !== null && now() - report.at <= OFFLINE_AFTER_MS;
          const agents = online ? report.agents : [];
          return { joinedAt, floor: { id, name, isOwner: id === OWNER_ID, online, agents } };
        })
        .sort((a, b) => Number(b.floor.isOwner) - Number(a.floor.isOwner) || a.joinedAt - b.joinedAt)
        .map(({ floor }) => floor);
      return { me: { id: memberId, isOwner }, floors };
    },

    async removeMember(session: string, id: string): Promise<void> {
      const { memberId, isOwner, fields } = await authenticate(session);
      if (id !== memberId && !isOwner) throw new BuildingError(403, "Só o dono do prédio pode fazer isto.");
      if (id === OWNER_ID) throw new BuildingError(400, "O dono não pode sair do prédio.");
      const sessions = sessionsOf(fields).filter((entry) => entry.memberId === id);
      await store.hdel(HASH, [
        `member:${id}`,
        `device:${id}`,
        `report:${id}`,
        ...sessions.map((entry) => entry.field),
      ]);
    },

    async createConnectCode(session: string): Promise<string> {
      const { memberId } = await authenticate(session);
      const code = secret();
      await store.put(`connect:${sha256(code)}`, memberId, CONNECT_SECONDS);
      return code;
    },

    async claimConnectCode(code: unknown): Promise<string> {
      const memberId = typeof code === "string" && code ? await store.take(`connect:${sha256(code)}`) : null;
      if (!memberId || !(await store.hget(HASH, `member:${memberId}`))) {
        throw new BuildingError(410, "Este código já foi usado ou expirou. Cria outro no site.");
      }
      const key = secret();
      await store.hset(HASH, { [`device:${memberId}`]: sha256(key) });
      return `${memberId}.${key}`;
    },

    async report(token: string, body: unknown): Promise<void> {
      const [memberId, key] = token.split(".");
      const saved = memberId && key ? await store.hget(HASH, `device:${memberId}`) : null;
      if (!saved || !matches(saved, sha256(key))) {
        throw new BuildingError(401, "Esta ligação foi terminada.");
      }
      const agents = parseReport(body);
      await store.hset(HASH, { [`report:${memberId}`]: JSON.stringify({ at: now(), agents }) });
    },
  };
}

export type Building = ReturnType<typeof createBuilding>;
