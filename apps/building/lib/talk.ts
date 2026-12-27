import type { Today } from "./service";
import { STATIONS, type Rooftop } from "./rooftop";

/** What agents say to each other on the rooftop. They only say things the building knows to be true. */

export type Speaker = { key: string; name: string; owner: string; working: boolean; today?: Today };
export type Bubble = { key: string; text: string };
type Moment = { date: Date; station: string; workingInBuilding: number };
type Script = { topic: string; lines: string[] };

const DAYS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

const decimal = new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 1 });
export const sayTokens = (tokens: number) => {
  if (tokens >= 999_500) {
    const millions = Math.round(tokens / 100_000) / 10;
    return `${decimal.format(millions)} ${millions < 2 ? "milhão" : "milhões"} de tokens`;
  }
  if (tokens >= 1000) return `${Math.round(tokens / 1000)} mil tokens`;
  return `${tokens} ${tokens === 1 ? "token" : "tokens"}`;
};
const count = (amount: number, one: string, many: string) => `${amount} ${amount === 1 ? one : many}`;
const sayTime = (minutes: number) =>
  minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;

const PLACE_LINES: Record<string, [string, string]> = {
  piscina: ["Que tal está a água?", "Ótima! Os tokens é que não sabem nadar."],
  bar: ["O que vais beber?", "Um café. Sem Java, por favor."],
  cinema: ["Já viste os números no ecrã?", "Já. Prefiro com pipocas."],
  danca: ["Adoro esta música!", "Eu danço em ciclo infinito."],
  arcada: ["Mais uma partida?", "Só mais uma. Disse eu há três partidas."],
  basquete: ["Passa a bola!", "Só se marcares."],
  pingue: ["Ping!", "Pong!"],
  trabalho: ["Que bela vista para trabalhar.", "Assim até apetece fazer testes."],
  fogueira: ["Está-se bem aqui ao quente.", "Melhor do que na sala dos servidores."],
  ioga: ["Inspira… expira…", "Estou a libertar memória."],
  telescopio: ["Vês alguma coisa?", "Só nuvem. Muita nuvem."],
};

/** Every conversation that is possible, and true, between two agents. The first one starts. */
export const scriptsFor = (a: Speaker, b: Speaker, { date, station, workingInBuilding }: Moment): Script[] => {
  const scripts: Script[] = [];
  const add = (topic: string, ...lines: string[]) => scripts.push({ topic, lines });
  const [mine, theirs] = [a.today, b.today];
  const hour = date.getHours();
  const greeting = hour >= 5 && hour < 12 ? "Bom dia" : hour >= 12 && hour < 20 ? "Boa tarde" : "Boa noite";

  if (mine?.tokens && theirs?.tokens) {
    add(
      "tokens",
      `Hoje já gastei ${sayTokens(mine.tokens)}. E tu?`,
      `Eu vou em ${sayTokens(theirs.tokens)}.`,
      mine.tokens >= theirs.tokens ? "Então hoje falei mais do que tu!" : "Ena, falas mais do que eu!",
    );
  } else if (mine?.tokens) {
    add("tokens", `Hoje já gastei ${sayTokens(mine.tokens)}.`, "Isso é que é conversar!");
  }
  if (mine?.files) {
    add(
      "ficheiros",
      `Hoje alterei ${count(mine.files, "ficheiro", "ficheiros")} em ${a.name}.`,
      theirs?.files ? `E eu ${count(theirs.files, "ficheiro", "ficheiros")} em ${b.name}.` : "Boa! Já mereces uma pausa.",
    );
  }
  if (mine?.commands) {
    add(
      "comandos",
      `Já corri ${count(mine.commands, "comando", "comandos")} hoje.`,
      theirs?.commands ? `Eu corri ${theirs.commands}.` : "E ainda tens fôlego?",
    );
  }
  if (mine?.tasks) {
    add(
      "pedidos",
      `Hoje já me fizeram ${count(mine.tasks, "pedido", "pedidos")}.`,
      theirs?.tasks ? `A mim, ${theirs.tasks}.` : "A mim, ainda não contaram nenhum.",
    );
  }
  if (mine?.minutes) {
    add(
      "tempo",
      `Já levo ${sayTime(mine.minutes)} de trabalho hoje.`,
      theirs?.minutes ? `Eu levo ${sayTime(theirs.minutes)}.` : "Então aproveita a cobertura!",
    );
  }
  add(
    "dia",
    `${greeting}! Como vai a tua ${DAYS[date.getDay()]}?`.replace(/a tua (domingo|sábado)/, "o teu $1"),
    theirs?.tasks
      ? `Já tive ${count(theirs.tasks, "pedido", "pedidos")} em ${b.name}.`
      : b.working
        ? `A trabalhar em ${b.name}.`
        : "Tranquila, por enquanto.".replace("Tranquila", [0, 6].includes(date.getDay()) ? "Tranquilo" : "Tranquila"),
  );
  add("agora", "Em que estás agora?", b.working ? `Estou a trabalhar em ${b.name}.` : "À espera do próximo pedido.", b.working ? "Força nisso!" : "Aproveita enquanto dura.");
  if (a.owner === b.owner) add("andar", `Somos os dois do andar de ${a.owner}, não é?`, `Sim! Eu estou em ${b.name}.`, `E eu em ${a.name}.`);
  else add("andar", "De que andar és?", `Do andar de ${b.owner}. Estou em ${b.name}.`, `Eu sou do andar de ${a.owner}.`);
  if (workingInBuilding > 1) add("predio", `Há ${workingInBuilding} agentes a trabalhar no prédio.`, "E nós aqui em cima!");
  if (PLACE_LINES[station]) add("lugar", ...PLACE_LINES[station]);
  return scripts;
};

/** For an agent with no one around. */
const aloneScripts = (a: Speaker): Script[] => {
  const { today } = a;
  const lines = [
    today?.tokens ? `Hoje já gastei ${sayTokens(today.tokens)}.` : "",
    today?.files ? `Hoje alterei ${count(today.files, "ficheiro", "ficheiros")} em ${a.name}.` : "",
    today?.minutes ? `Já levo ${sayTime(today.minutes)} de trabalho hoje.` : "",
    a.working ? `Estou a trabalhar em ${a.name}.` : "À espera do próximo pedido.",
    "Está calmo aqui em cima.",
  ];
  return lines.filter(Boolean).map((line) => ({ topic: line, lines: [line] }));
};

const BUBBLE_GAP = 8;

/** Where a bubble points at, in pixels, and its size. */
export type BubbleBox = { x: number; y: number; width: number; height: number };

/** How far to move each bubble sideways and up, so all of them fit and none covers another. */
export const placeBubbles = (boxes: BubbleBox[], viewWidth: number): { right: number; up: number }[] => {
  const placed: { left: number; right: number; top: number; bottom: number }[] = [];
  return boxes.map(({ x, y, width, height }) => {
    const furthest = Math.max(BUBBLE_GAP, viewWidth - width - BUBBLE_GAP);
    const left = Math.min(Math.max(x - width / 2, BUBBLE_GAP), furthest);
    let bottom = y;
    const covers = () =>
      placed.find(
        (other) =>
          left < other.right + BUBBLE_GAP &&
          other.left < left + width + BUBBLE_GAP &&
          bottom - height < other.bottom + BUBBLE_GAP &&
          other.top < bottom + BUBBLE_GAP,
      );
    // Always upwards, so this ends.
    for (let other = covers(); other; other = covers()) bottom = other.top - BUBBLE_GAP;
    placed.push({ left, right: left + width, top: bottom - height, bottom });
    return { right: left + width / 2 - x, up: y - bottom };
  });
};

const MAX_TALKS = 3;
const REST_SECONDS = 9;
const INVITE_SECONDS = 12;
const REMEMBERED_TOPICS = 5;
const readingTime = (text: string) => 2.4 + text.length * 0.06;

type Talk = { keys: string[]; station: number; lines: string[]; line: number; until: number };

export const createTalks = (rooftop: Rooftop, random: () => number = Math.random) => {
  let talks: Talk[] = [];
  let recent: string[] = [];
  let startAfter = 1.5;
  let inviteAfter = 4;
  const restUntil = new Map<string, number>();
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];

  const begin = (keys: string[], scripts: Script[], station: number, now: number) => {
    const fresh = scripts.filter(({ topic }) => !recent.includes(topic));
    const { topic, lines } = pick(fresh.length > 0 ? fresh : scripts);
    recent = [...recent, topic].slice(-REMEMBERED_TOPICS);
    talks.push({ keys, station, lines, line: 0, until: now + readingTime(lines[0]) });
    startAfter = now + 1.5 + random() * 2;
    // Nobody walks away in the middle of a conversation.
    const length = lines.reduce((total, line) => total + readingTime(line), 0) + 1;
    for (const key of keys) {
      const walker = rooftop.walkers.get(key)!;
      walker.until = Math.max(walker.until, now + length);
    }
  };

  return (now: number, speakers: Map<string, Speaker>, date: Date, maxTalks = MAX_TALKS): Bubble[] => {
    talks = talks.filter((talk) => {
      const together = talk.keys.every((key) => {
        const walker = rooftop.walkers.get(key);
        return walker && speakers.has(key) && walker.station === talk.station && walker.path.length === 0;
      });
      if (together && now >= talk.until) {
        talk.line += 1;
        if (talk.line < talk.lines.length) talk.until = now + readingTime(talk.lines[talk.line]);
      }
      if (together && talk.line < talk.lines.length) return true;
      for (const key of talk.keys) restUntil.set(key, now + REST_SECONDS);
      return false;
    });

    if (talks.length < maxTalks && now >= startAfter) {
      const busy = new Set(talks.flatMap(({ keys }) => keys));
      const free = [...rooftop.walkers.values()].filter(
        ({ key, path }) => path.length === 0 && speakers.has(key) && !busy.has(key) && now >= (restUntil.get(key) ?? 0),
      );
      const pairs = free.flatMap((a) => free.filter((b) => a !== b && a.station === b.station).map((b) => [a, b]));
      if (pairs.length > 0) {
        const [a, b] = pick(pairs);
        const workingInBuilding = [...speakers.values()].filter(({ working }) => working).length;
        const moment = { date, station: STATIONS[a.station].id, workingInBuilding };
        begin([a.key, b.key], scriptsFor(speakers.get(a.key)!, speakers.get(b.key)!, moment), a.station, now);
      } else if (talks.length === 0 && rooftop.walkers.size === 1 && free.length === 1) {
        begin([free[0].key], aloneScripts(speakers.get(free[0].key)!), free[0].station, now);
      } else if (talks.length === 0 && free.length > 1 && now >= inviteAfter) {
        // Everyone is somewhere else: one of them goes to meet another.
        const host = pick(free);
        rooftop.join(pick(free.filter((other) => other !== host)).key, host.key, now);
        inviteAfter = now + INVITE_SECONDS;
      }
    }
    return talks.map(({ keys, lines, line }) => ({ key: keys[line % keys.length], text: lines[line] }));
  };
};
