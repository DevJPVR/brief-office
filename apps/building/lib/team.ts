import { randomBytes } from "node:crypto";
import { MAX_HELP_TEXT, MAX_TIP_TEXT, MAX_TIP_TITLE, MAX_WEEK_ITEMS, MAX_WEEK_PROJECT, MAX_WEEK_TEXT } from "./limits";
import type { FurnitureSeed } from "@/features/retro-office/core/types";
import { parseLayout } from "./layout";
import { MAX_PRESENCE_TEXT, PRESENCE_MODES, type Presence, type PresenceMode } from "./presence";
import { BuildingError, cleanText, entries, hasOnlyKeys, parse, type Fields } from "./records";
import type { Store } from "./store";
import type { FoundTasks } from "./clickup";
import type { TasksView } from "./tasks";
import type { Tip } from "./tips";
import { mondayOf, projectNames, type WeekItem, type WeekPart, type WeekView } from "./week";

/** An old "in a meeting" is worse than nothing. */
const PRESENCE_MS = 12 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const HELP_MS = 7 * DAY_MS;
const WEEK_MS = 7 * DAY_MS;
/** Weekly summaries are deleted after this many weeks. */
const WEEKS_KEPT = 8;
/** One field per person. The time of the last change is with the rest, as `layout:<member>`. */
const LAYOUTS = "layouts";
const TIPS = "tips";
const MAX_TIPS = 300;

type SavedTip = Pick<Tip, "title" | "text" | "at"> & { by: string };

/** Someone asking everyone for help. `at` also tells one request from the next. */
export type Help = { text: string; at: number; helpers: { id: string; name: string }[] };

/** Where the boards get their tasks. */
export type TaskSource = {
  tasksOf: (email: string) => Promise<FoundTasks | null>;
  /** Whether people see each other's boards, and not only their own. */
  shared: boolean;
};

type Auth = { memberId: string; admin: boolean; fields: Fields };

/**
 * What people tell each other in the building. Kept in the same hash as the rest:
 *   presence:<member>, help:<member>, helper:<who asked>:<who helps>
 * Each week has a hash of its own, `week:<monday>`, with one field per person.
 * Tips are in a hash of their own: tip:<id>, useful:<tip>:<member>
 */
export function createTeam({ store, hash, now, authenticate, periodsOf, taskSource }: {
  store: Store;
  hash: string;
  now: () => number;
  authenticate: (session: string) => Promise<Auth>;
  taskSource?: TaskSource | null;
  periodsOf: (memberId: string, fields: Fields, days: number) => Promise<{ name: string; since: number }[]>;
}) {
  const savedHelp = (fields: Fields, memberId: string) => {
    const saved = parse<{ text: string; at: number }>(fields[`help:${memberId}`]);
    return saved && now() - saved.at < HELP_MS ? saved : null;
  };

  const weekKey = (monday: string) => `week:${monday}`;

  /** A tip with every mark it got. */
  const tipFields = (saved: Fields, id: string) =>
    Object.keys(saved).filter((field) => field === `tip:${id}` || field.startsWith(`useful:${id}:`));

  return {
    presenceOf(fields: Fields, memberId: string): Presence | null {
      const saved = parse<Presence & { at: number }>(fields[`presence:${memberId}`]);
      return saved && now() - saved.at < PRESENCE_MS ? { mode: saved.mode, text: saved.text } : null;
    },

    helpOf(fields: Fields, memberId: string): Help | null {
      const saved = savedHelp(fields, memberId);
      if (!saved) return null;
      const helpers = entries<number>(fields, `helper:${memberId}:`).flatMap(({ id, value }) => {
        const person = parse<{ name: string }>(fields[`member:${id}`]);
        // Offers made to an earlier request do not count.
        return person && value === saved.at ? [{ id, name: person.name }] : [];
      });
      return { ...saved, helpers };
    },

    layoutAt: (fields: Fields, memberId: string) => parse<number>(fields[`layout:${memberId}`]),

    /** Everything about someone who leaves. */
    async erase(memberId: string, fields: Fields): Promise<void> {
      const offers = Object.keys(fields).filter(
        (field) => field.startsWith("helper:") && field.split(":").slice(1).includes(memberId),
      );
      await store.hdel(hash, [`presence:${memberId}`, `help:${memberId}`, `layout:${memberId}`, ...offers]);
      await store.hdel(LAYOUTS, [memberId]);
      await Promise.all(
        Array.from({ length: WEEKS_KEPT + 1 }, (_, index) =>
          store.hdel(weekKey(mondayOf(now() - index * WEEK_MS)), [memberId]),
        ),
      );
      const saved = await store.hgetall(TIPS);
      const own = entries<SavedTip>(saved, "tip:").filter(({ value }) => value.by === memberId);
      const marks = Object.keys(saved).filter((field) => field.startsWith("useful:") && field.endsWith(`:${memberId}`));
      await store.hdel(TIPS, [...new Set([...own.flatMap(({ id }) => tipFields(saved, id)), ...marks])]);
    },

    actions: {
      /** People only ever speak for themselves. Without a mode, they say nothing. */
      async setPresence(session: string, body: Record<string, unknown>): Promise<void> {
        const { memberId } = await authenticate(session);
        const field = `presence:${memberId}`;
        if (hasOnlyKeys(body, ["mode"]) && body.mode === null) return store.hdel(hash, [field]);
        if (!hasOnlyKeys(body, ["mode", "text"]) || !PRESENCE_MODES.includes(body.mode as PresenceMode)) {
          throw new BuildingError(400, "Pedido inválido.");
        }
        const text = cleanText(body.text, MAX_PRESENCE_TEXT, { required: false });
        await store.hset(hash, { [field]: JSON.stringify({ mode: body.mode, text, at: now() }) });
      },

      /** Read from ClickUp each time, never kept in the building's database. */
      async tasks(session: string, ownerId: string): Promise<TasksView> {
        const { memberId, fields } = await authenticate(session);
        if (!taskSource) return { state: "off" };
        if (ownerId !== memberId && !taskSource.shared) return { state: "private" };
        const owner = parse<{ email: string }>(fields[`member:${ownerId}`]);
        if (!owner) throw new BuildingError(404, "Este andar já não existe.");
        const found = await taskSource.tasksOf(owner.email);
        return found ? { state: "ready", ...found } : { state: "unknown" };
      },

      /** The furniture of a floor, or null when it is as it came. */
      async layout(session: string, ownerId: string): Promise<FurnitureSeed[] | null> {
        await authenticate(session);
        const [saved] = await store.hmget(LAYOUTS, [ownerId]);
        return parse<FurnitureSeed[]>(saved);
      },

      /** People only furnish their own floor. Without items, it goes back to the original. */
      async saveLayout(session: string, body: Record<string, unknown>): Promise<void> {
        const { memberId } = await authenticate(session);
        if (!hasOnlyKeys(body, ["items"])) throw new BuildingError(400, "Pedido inválido.");
        if (body.items === null) {
          await store.hdel(hash, [`layout:${memberId}`]);
          return store.hdel(LAYOUTS, [memberId]);
        }
        await store.hset(LAYOUTS, { [memberId]: JSON.stringify(parseLayout(body.items)) });
        await store.hset(hash, { [`layout:${memberId}`]: JSON.stringify(now()) });
      },

      /** One open request per person. Without a text, it is closed. */
      async askForHelp(session: string, body: Record<string, unknown>): Promise<void> {
        const { memberId, fields } = await authenticate(session);
        if (!hasOnlyKeys(body, ["text"])) throw new BuildingError(400, "Pedido inválido.");
        const text = body.text === null ? null : cleanText(body.text, MAX_HELP_TEXT, { lines: true });
        const offers = entries(fields, `helper:${memberId}:`).map(({ field }) => field);
        await store.hdel(hash, text === null ? [`help:${memberId}`, ...offers] : offers);
        if (text !== null) await store.hset(hash, { [`help:${memberId}`]: JSON.stringify({ text, at: now() }) });
      },

      /** `at` says which request was on the screen, in case it changed meanwhile. */
      async offerHelp(session: string, ownerId: string, body: Record<string, unknown>): Promise<void> {
        const { memberId, fields } = await authenticate(session);
        if (!hasOnlyKeys(body, ["at", "helping"]) || typeof body.helping !== "boolean" || ownerId === memberId) {
          throw new BuildingError(400, "Pedido inválido.");
        }
        const field = `helper:${ownerId}:${memberId}`;
        if (!body.helping) return store.hdel(hash, [field]);
        const request = savedHelp(fields, ownerId);
        if (!request || request.at !== body.at) throw new BuildingError(409, "Esse pedido já foi fechado ou mudou.");
        await store.hset(hash, { [field]: JSON.stringify(request.at) });
      },

      async tips(session: string): Promise<Tip[]> {
        const { memberId, fields } = await authenticate(session);
        const saved = await store.hgetall(TIPS);
        return entries<SavedTip>(saved, "tip:")
          .flatMap(({ id, value: { by, ...tip } }): Tip[] => {
            const author = parse<{ name: string }>(fields[`member:${by}`]);
            if (!author) return [];
            const useful = entries(saved, `useful:${id}:`).length;
            const usefulToMe = `useful:${id}:${memberId}` in saved;
            return [{ id, ...tip, author: { id: by, name: author.name }, useful, usefulToMe }];
          })
          .sort((a, b) => b.useful - a.useful || b.at - a.at);
      },

      async addTip(session: string, body: Record<string, unknown>): Promise<void> {
        const { memberId } = await authenticate(session);
        if (!hasOnlyKeys(body, ["title", "text"])) throw new BuildingError(400, "Pedido inválido.");
        const tip: SavedTip = {
          by: memberId,
          title: cleanText(body.title, MAX_TIP_TITLE),
          text: cleanText(body.text, MAX_TIP_TEXT, { lines: true }),
          at: now(),
        };
        if (entries(await store.hgetall(TIPS), "tip:").length >= MAX_TIPS) {
          throw new BuildingError(409, "A estante está cheia. Apaga algum truque antigo primeiro.");
        }
        await store.hset(TIPS, { [`tip:${randomBytes(8).toString("hex")}`]: JSON.stringify(tip) });
      },

      async markTip(session: string, id: string, body: Record<string, unknown>): Promise<void> {
        const { memberId } = await authenticate(session);
        if (!hasOnlyKeys(body, ["useful"]) || typeof body.useful !== "boolean") {
          throw new BuildingError(400, "Pedido inválido.");
        }
        const field = `useful:${id}:${memberId}`;
        if (!body.useful) return store.hdel(TIPS, [field]);
        const [tip] = await store.hmget(TIPS, [`tip:${id}`]);
        if (!tip) throw new BuildingError(404, "Esse truque já foi apagado.");
        await store.hset(TIPS, { [field]: "1" });
      },

      /** People delete what they wrote; the admin can delete anything. */
      async removeTip(session: string, id: string): Promise<void> {
        const { memberId, admin } = await authenticate(session);
        const saved = await store.hgetall(TIPS);
        const tip = parse<SavedTip>(saved[`tip:${id}`]);
        if (!tip) throw new BuildingError(404, "Esse truque já foi apagado.");
        if (tip.by !== memberId && !admin) throw new BuildingError(403, "Só quem o escreveu pode apagar este truque.");
        await store.hdel(TIPS, tipFields(saved, id));
      },

      async week(session: string, weeksAgo: 0 | 1): Promise<WeekView> {
        const { memberId, fields } = await authenticate(session);
        const week = mondayOf(now() - weeksAgo * WEEK_MS);
        const start = Date.parse(week);
        const [saved, periods] = await Promise.all([
          store.hgetall(weekKey(week)),
          periodsOf(memberId, fields, 7 * (weeksAgo + 1)),
        ]);
        const parts = Object.entries(saved).flatMap(([id, text]): WeekPart[] => {
          const person = parse<{ name: string }>(fields[`member:${id}`]);
          return person ? [{ id, name: person.name, items: JSON.parse(text) as WeekItem[] }] : [];
        });
        const worked = periods.filter(({ since }) => since >= start && since < start + WEEK_MS);
        return {
          week,
          parts: parts.sort((a, b) => a.name.localeCompare(b.name, "pt")),
          suggestions: projectNames(worked.map(({ name }) => name)),
        };
      },

      async shareWeek(session: string, body: Record<string, unknown>): Promise<void> {
        const { memberId } = await authenticate(session);
        if (!hasOnlyKeys(body, ["week", "items"]) || !Array.isArray(body.items) || body.items.length > MAX_WEEK_ITEMS) {
          throw new BuildingError(400, "Pedido inválido.");
        }
        const week = [0, 1].map((weeksAgo) => mondayOf(now() - weeksAgo * WEEK_MS)).find((monday) => monday === body.week);
        if (!week) throw new BuildingError(409, "Essa semana já fechou. Abre outra vez o resumo.");
        const items = body.items.map((item: unknown): WeekItem => {
          if (!hasOnlyKeys(item, ["project", "text"])) throw new BuildingError(400, "Pedido inválido.");
          return {
            project: cleanText(item.project, MAX_WEEK_PROJECT),
            text: cleanText(item.text, MAX_WEEK_TEXT, { lines: true }),
          };
        });
        if (items.length === 0) return store.hdel(weekKey(week), [memberId]);
        await store.hset(weekKey(week), { [memberId]: JSON.stringify(items) });
        await store.expireAt(weekKey(week), Date.parse(week) + WEEKS_KEPT * WEEK_MS);
      },
    },
  };
}
