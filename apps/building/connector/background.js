"use strict";

// Runs without a window: keeps the building up to date and serves the settings
// page to this computer only. The fixed port also means only one copy runs.

const http = require("http");
const { randomBytes } = require("crypto");
const { ConnectorError, createConnector, readConfig, writeConfig } = require("./core.js");
const { createChats } = require("./chats.js");
const { chatsPage, pullsPage } = require("./private-pages.js");
const { createPulls } = require("./pulls.js");
const { settingsPage } = require("./settings-page.js");

const PAGES = { "/": settingsPage, "/conversas": chatsPage, "/prs": pullsPage };

const PORT = 47821;
const MAX_BODY_BYTES = 256 * 1024;
const POLL_INTERVAL_MS = 1000;

/** Known only to programs of this user, because the settings file is private. */
const readKey = (configFile) => {
  const config = readConfig(configFile);
  if (!config.localKey) {
    config.localKey = randomBytes(24).toString("hex");
    writeConfig(configFile, config);
  }
  return config.localKey;
};

const readBody = async (request) => {
  let text = "";
  for await (const chunk of request) {
    text += chunk;
    if (text.length > MAX_BODY_BYTES) throw new Error("Too large.");
  }
  return JSON.parse(text || "{}");
};

/**
 * @param {{
 *   configFile: string, claudeConfigDir?: string, port?: number, remove: () => void,
 *   exit: () => void, fetch?: typeof globalThis.fetch, now?: () => number,
 *   runGh?: (args: string[], input?: string) => Promise<string>,
 * }} options
 */
async function runInBackground({ configFile, port = PORT, remove, exit, runGh, ...rest }) {
  const localKey = readKey(configFile);
  const connector = createConnector({ configFile, log: () => {}, ...rest });
  const chats = createChats({ configDir: rest.claudeConfigDir, now: rest.now });
  const pulls = createPulls({ run: runGh });
  let ended = false;
  let stopping = false;

  const leave = async () => {
    if (stopping) return;
    stopping = true;
    clearInterval(timer);
    server.close();
    await connector.stop();
    exit();
  };

  const server = http.createServer(async (request, response) => {
    const { port: actual } = /** @type {import("net").AddressInfo} */ (server.address() ?? { port });
    const hosts = [`127.0.0.1:${actual}`, `localhost:${actual}`];
    const reply = (status, body, type = "application/json", headers = {}) =>
      response
        .writeHead(status, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers })
        .end(body);
    try {
      // The host check stops other sites from reaching this page under a name of their own.
      if (!hosts.includes(request.headers.host ?? "")) return reply(403, "{}");
      const { pathname, searchParams } = new URL(request.url ?? "/", "http://localhost");
      const route = `${request.method} ${pathname}`;
      if (request.method === "GET" && Object.hasOwn(PAGES, pathname)) {
        const nonce = randomBytes(16).toString("base64");
        return reply(200, PAGES[pathname](nonce), "text/html", {
          "Content-Security-Policy": `default-src 'none'; connect-src 'self'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
          "Referrer-Policy": "no-referrer",
        });
      }
      if (route === "GET /state") return reply(200, JSON.stringify({ ...connector.settings(), ended }));
      if (request.method === "GET") {
        // Only a page of this same address can send this header: from any other, the browser asks first and is refused.
        if (request.headers["x-local-page"] !== "1") return reply(403, "{}");
        if (pathname === "/conversas/lista") return reply(200, JSON.stringify({ sessions: chats.list() }));
        if (pathname === "/conversas/ler") {
          const chat = chats.read(searchParams.get("id") ?? "", searchParams.get("version"));
          return chat ? reply(200, JSON.stringify(chat)) : reply(404, "{}");
        }
        if (pathname === "/prs/lista") return reply(200, JSON.stringify(await pulls.list()));
        if (pathname === "/prs/ler") return reply(200, JSON.stringify(await pulls.read(searchParams.get("repo"), searchParams.get("number"))));
        return reply(404, "{}");
      }
      const fromPage = hosts.some((host) => request.headers.origin === `http://${host}`);
      const fromInstaller = request.headers["x-local-key"] === localKey;
      if (request.method !== "POST" || !(fromPage || fromInstaller)) return reply(403, "{}");
      if (route === "POST /save") connector.saveSettings(await readBody(request));
      else if (route === "POST /pause") connector.pause();
      else if (route === "POST /prs/responder") await pulls.review(await readBody(request));
      else if (route === "POST /remove") remove();
      else if (route !== "POST /quit") return reply(404, "{}");
      reply(200, "{}", undefined, { Connection: "close" });
      if (route === "POST /remove" || route === "POST /quit") await leave();
    } catch (error) {
      if (!response.headersSent) reply(400, JSON.stringify(typeof error?.reason === "string" ? { reason: error.reason } : {}));
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(undefined));
  });

  let busy = false;
  const tick = async () => {
    chats.forget();
    if (busy || ended || stopping) return;
    busy = true;
    try {
      await connector.tick();
    } catch (error) {
      // Refused by the building: stay open, so the page can say what to do.
      if (error instanceof ConnectorError) ended = true;
      else console.error(error);
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(tick, POLL_INTERVAL_MS);
  await tick();
  return { server, tick, leave };
}

/** Asks a copy that is already running to leave, and waits until it has. */
async function quitRunning({ configFile, port = PORT }) {
  const { localKey } = readConfig(configFile);
  const url = `http://127.0.0.1:${port}`;
  const answers = (route, init = {}) =>
    fetch(`${url}${route}`, { ...init, signal: AbortSignal.timeout(2000) }).then((response) => response.ok, () => false);
  if (!localKey || !(await answers("/quit", { method: "POST", headers: { "X-Local-Key": localKey } }))) return;
  for (let attempt = 0; attempt < 60 && (await answers("/state")); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

module.exports = { PORT, quitRunning, runInBackground };
