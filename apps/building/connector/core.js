"use strict";

// Sends which Claude Code sessions are open on this computer, and whether each
// one is working, to a shared building. What leaves the computer is a name for
// each project and, if the user agrees, how much was done today in numbers.
// Never conversations, paths or session ids.

const fs = require("fs");
const os = require("os");
const path = require("path");
const { randomBytes } = require("crypto");
const { createClaudeSessions } = require("../../../server/claude-sessions.js");
const { createTodayCounter } = require("./today.js");

const MAX_AGENTS = 20;
const MAX_NAME = 36; // Leaves room for the number of repeated sessions.
const MIN_SEND_INTERVAL_MS = 5_000;
const HEARTBEAT_MS = 60_000;
const COUNT_INTERVAL_MS = 15_000;
const MAX_RETRY_MS = 60_000;
const REQUEST_TIMEOUT_MS = 10_000;

/** An error whose message is meant for the user. */
class ConnectorError extends Error {}

const cleanName = (text) => text.replace(/\p{C}/gu, "").trim().slice(0, MAX_NAME).trim();

/** The project of a session. The separate copies Claude makes of a project belong to it. */
const projectOf = ({ workspace }) => workspace.replace(/[\\/]\.claude[\\/]worktrees[\\/].*$/, "");

/** The folder's name, except for the personal folder, which is usually the person's user name. */
const folderName = (project) =>
  project === os.homedir() ? "Sem projeto" : cleanName(project.split(/[\\/]/).filter(Boolean).pop() ?? "") || "Projeto";

/** Turns sessions into what is sent. Projects without a name are left out. */
function createReportBuilder() {
  const ids = new Map();
  return (sessions, nameOf, todayOf) => {
    const count = new Map();
    const agents = [];
    for (const session of sessions) {
      const project = projectOf(session);
      const name = nameOf(project);
      if (!name || agents.length === MAX_AGENTS) continue;
      if (!ids.has(session.id)) ids.set(session.id, randomBytes(8).toString("hex"));
      const number = (count.get(project) ?? 0) + 1;
      count.set(project, number);
      agents.push({
        id: ids.get(session.id),
        name: number === 1 ? name : `${name} ${number}`,
        status: session.runId ? "working" : "idle",
        ...(session.waiting ? { waiting: true } : {}),
        ...todayOf(session),
      });
    }
    return { agents };
  };
}

function readConfig(file) {
  try {
    const config = JSON.parse(fs.readFileSync(file, "utf8"));
    return { ...config, projects: config.projects ?? {} };
  } catch {
    return { projects: {} };
  }
}

function writeConfig(file, config) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(temporary, file);
}

function parseSite(text) {
  const url = URL.canParse(text) ? new URL(text) : null;
  const local = url && ["localhost", "127.0.0.1"].includes(url.hostname);
  if (!url || (url.protocol !== "https:" && !(local && url.protocol === "http:"))) {
    throw new ConnectorError("O endereço do prédio não é válido. Copia o comando completo do site.");
  }
  return url.origin;
}

/**
 * Without "ask", choices are made with saveSettings instead of in a terminal.
 * @param {{
 *   configFile: string, claudeConfigDir?: string,
 *   ask?: (question: string) => Promise<string>, log: (text: string) => void,
 *   fetch?: typeof globalThis.fetch, now?: () => number,
 * }} options
 */
function createConnector({ configFile, claudeConfigDir, ask, log, fetch = globalThis.fetch, now = Date.now }) {
  const config = readConfig(configFile);
  const sessions = createClaudeSessions({ configDir: claudeConfigDir, readMessages: false });
  const buildReport = createReportBuilder();
  const countToday = createTodayCounter(
    claudeConfigDir ?? (process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude")),
  );
  let todayBySession = new Map();
  let countedAt = -Infinity;
  let lastState = null;
  let lastSentAt = -Infinity;
  let retryAt = -Infinity;
  let retryDelay = 0;
  let asking = false;

  const post = async (route, body, headers = {}) =>
    fetch(`${config.site}${route}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body,
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

  const save = () => writeConfig(configFile, config);

  /** What a project is called in the building, or null when it is not shown. */
  const nameOf = (project) => {
    const choice = Object.hasOwn(config.projects, project) ? config.projects[project] : null;
    if (choice) return choice.name ?? null;
    return config.shareNew ? folderName(project) : null;
  };
  // Someone who already confirmed in the terminal does not have to start again.
  const isSharing = () => config.sharing ?? Object.values(config.projects).some(({ name }) => name);
  const todayOf = ({ id }) => {
    const today = config.shareToday ? todayBySession.get(id) : null;
    return today ? { today } : {};
  };
  const currentReport = () => (ask || isSharing() ? buildReport(sessions.list(), nameOf, todayOf) : { agents: [] });
  const updateToday = () => {
    if (!config.shareToday || !(ask || isSharing()) || now() - countedAt < COUNT_INTERVAL_MS) return;
    countedAt = now();
    const shown = sessions.list().filter((session) => nameOf(projectOf(session)));
    todayBySession = new Map(shown.map(({ id }) => [id, countToday(id.replace(/^session-/, ""), Date.now())]));
  };
  const openProjects = () => [...new Set(sessions.list().map(projectOf))];

  const undecidedProjects = () =>
    ask && !config.shareNew ? openProjects().filter((project) => !Object.hasOwn(config.projects, project)) : [];

  const askAboutProjects = async () => {
    for (let pending = undecidedProjects(); pending.length > 0; pending = undecidedProjects()) {
      const [workspace] = pending;
      log(`\nProjeto encontrado: ${workspace}`);
      const name = cleanName(await ask("Nome a mostrar no prédio (Enter para o esconder): "));
      config.projects[workspace] = name ? { name } : { hidden: true };
      save();
    }
  };

  const describe = ({ agents }) =>
    agents.length === 0
      ? "  (nenhum agente)"
      : agents
          .map((agent) => `  ${agent.name}: ${agent.status === "working" ? "a trabalhar" : "parado"}`)
          .join("\n");

  return {
    /**
     * Pairs with the site when given a code, and settles what is shared.
     * @param {{ site?: string, code?: string, chooseAgain?: boolean }} [options]
     */
    async start({ site, code, chooseAgain = false } = {}) {
      if (code) {
        const wanted = parseSite(site ?? "");
        // The connection this computer already has is replaced, so nobody shows up twice.
        const previous = config.site === wanted && config.token ? { Authorization: `Bearer ${config.token}` } : {};
        config.site = wanted;
        const response = await post("/api/connect/claim", JSON.stringify({ code }), previous).catch(() => {
          throw new ConnectorError("Não consegui ligar ao prédio. Verifica a internet e tenta de novo.");
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || typeof result.token !== "string") {
          throw new ConnectorError(result.error ?? "O prédio não aceitou o código.");
        }
        config.token = result.token;
        save();
      }
      if (!config.site || !config.token) {
        throw new ConnectorError('Falta ligar este PC. No site, carrega em "Ligar os meus agentes".');
      }
      if (!ask) return;
      if (chooseAgain) Object.assign(config, { projects: {}, shareNew: false });
      sessions.poll();
      const needsConfirmation = undecidedProjects().length > 0;
      await askAboutProjects();
      log(`\nÉ isto que o prédio vai ver:\n${describe(currentReport())}`);
      log("Quando cada agente trabalhou fica no teu histórico durante 90 dias, e só tu o vês no prédio.");
      log("As conversas, os ficheiros e as pastas nunca são enviados.");
      if (needsConfirmation && !/^s(im)?$/i.test((await ask("\nPartilhar? (s/n) ")).trim())) {
        config.projects = {};
        save();
        throw new ConnectorError("Nada foi partilhado.");
      }
    },

    /** Called every second: sends changes, and a sign of life once a minute. */
    async tick() {
      sessions.poll();
      if (!asking && undecidedProjects().length > 0) {
        asking = true;
        void askAboutProjects().finally(() => (asking = false));
      }
      updateToday();
      const report = currentReport();
      const body = JSON.stringify(report);
      // Numbers change all the time while an agent works, so they wait for the next sign of life.
      const state = JSON.stringify(report.agents.map(({ id, name, status, waiting }) => [id, name, status, waiting]));
      const time = now();
      const due = state === lastState ? HEARTBEAT_MS : MIN_SEND_INTERVAL_MS;
      if (time < retryAt || time - lastSentAt < due) return;
      const response = await post("/api/report", body, { Authorization: `Bearer ${config.token}` }).catch(
        () => null,
      );
      if (response?.status === 401) {
        throw new ConnectorError(
          'Esta ligação foi terminada. Para voltar, carrega em "Ligar os meus agentes" no site.',
        );
      }
      if (!response?.ok) {
        if (retryDelay === 0) log("Sem ligação ao prédio. Vou continuar a tentar.");
        retryDelay = Math.min(MAX_RETRY_MS, retryDelay * 2 || MIN_SEND_INTERVAL_MS);
        retryAt = time + retryDelay;
        return;
      }
      if (retryDelay > 0) log("Ligação ao prédio recuperada.");
      retryDelay = 0;
      retryAt = -Infinity;
      lastState = state;
      lastSentAt = time;
    },

    settings() {
      sessions.poll();
      const open = openProjects();
      return {
        site: config.site ?? null,
        sharing: isSharing(),
        shareNew: config.shareNew ?? null,
        shareToday: config.shareToday ?? null,
        projects: [...new Set([...open, ...Object.keys(config.projects)])].map((project) => {
          const choice = Object.hasOwn(config.projects, project) ? config.projects[project] : null;
          return {
            path: project,
            name: choice?.name ?? folderName(project),
            open: open.includes(project),
            decided: choice !== null,
            visible: Boolean(choice?.name),
          };
        }),
      };
    },

    /** @param {{ shareNew?: unknown, shareToday?: unknown, projects?: unknown }} choices */
    saveSettings({ shareNew, shareToday, projects }) {
      const known = new Set([...openProjects(), ...Object.keys(config.projects)]);
      for (const entry of Array.isArray(projects) ? projects : []) {
        if (!known.has(entry?.path)) continue;
        const name = entry.visible && typeof entry.name === "string" ? cleanName(entry.name) || folderName(entry.path) : "";
        config.projects[entry.path] = name ? { name } : { hidden: true };
      }
      config.shareNew = shareNew === true;
      config.shareToday = shareToday === true;
      config.sharing = true;
      countedAt = -Infinity;
      lastSentAt = -Infinity;
      save();
    },

    pause() {
      config.sharing = false;
      save();
    },

    /** Empties the floor straight away instead of waiting for it to time out. */
    async stop() {
      await post("/api/report", JSON.stringify({ agents: [] }), {
        Authorization: `Bearer ${config.token}`,
      }).catch(() => null);
    },
  };
}

module.exports = { ConnectorError, createConnector, readConfig, writeConfig };
