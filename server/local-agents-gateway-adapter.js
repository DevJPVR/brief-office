"use strict";

// Gateway adapter that exposes the agent CLIs installed on this machine
// (Claude Code, Codex, Gemini, OpenCode) as office agents. Every run is
// read-only: agents can inspect the workspace but not change it.
// Claude Code sessions already open in a terminal appear as agents of their own,
// which can be watched but not messaged.

const fs = require("fs");
const http = require("http");
const path = require("path");
const { spawn } = require("child_process");
const { randomUUID } = require("crypto");
const { WebSocketServer } = require("ws");
const { createClaudeSessions } = require("./claude-sessions");

const ADAPTER_PORT = parseInt(process.env.LOCAL_AGENTS_ADAPTER_PORT || "18789", 10);
const WORKSPACE = path.resolve(process.env.LOCAL_AGENTS_WORKSPACE || process.cwd());
const RUN_TIMEOUT_MS = 10 * 60 * 1000;
const MAIN_KEY = "main";
const DEFAULT_MODEL = "default";

const withModel = (args, flag, model) => (model ? [...args, flag, model] : args);

// parse(event) returns any of { sessionId, delta, text, error }.
// `delta` appends to the reply; `text` is a complete block of it.
const CLI_AGENTS = [
  {
    id: "claude",
    name: "Claude Code",
    role: "Anthropic",
    emoji: "🟠",
    command: "claude",
    loginHint: "Run `claude` in a terminal and sign in.",
    build: ({ message, sessionId, model }) => ({
      args: withModel(
        [
          "-p",
          "--output-format", "stream-json",
          "--include-partial-messages",
          "--verbose",
          "--permission-mode", "plan",
          "--strict-mcp-config",
          "--tools", "Read,Grep,Glob",
          ...(sessionId ? ["--resume", sessionId] : []),
        ],
        "--model",
        model
      ),
      stdin: message,
    }),
    parse: (event) => {
      if (event.type === "system" && event.subtype === "init") return { sessionId: event.session_id };
      if (event.type === "stream_event" && !event.parent_tool_use_id) {
        const inner = event.event || {};
        if (inner.type === "content_block_start" && inner.content_block?.type === "text") return { text: "" };
        if (inner.delta?.type === "text_delta") return { delta: inner.delta.text };
      }
      if (event.type === "result" && event.is_error) {
        return { error: event.result || (event.errors || []).join("; ") || "Claude Code failed." };
      }
      return {};
    },
  },
  {
    id: "codex",
    name: "Codex",
    role: "OpenAI",
    emoji: "🟢",
    command: "codex",
    loginHint: "Run `codex login` in a terminal.",
    build: ({ message, sessionId, model }) => ({
      args: [
        "exec",
        ...(sessionId ? ["resume"] : []),
        ...withModel(["--json", "-c", 'sandbox_mode="read-only"'], "-m", model),
        ...(sessionId ? [sessionId] : []),
        "-",
      ],
      stdin: message,
    }),
    parse: (event) => {
      if (event.type === "thread.started") return { sessionId: event.thread_id };
      if (event.type === "item.completed" && event.item?.type === "agent_message") {
        return { text: event.item.text };
      }
      if (event.type === "turn.failed") return { error: event.error?.message || "Codex failed." };
      return {};
    },
  },
  {
    id: "gemini",
    name: "Gemini",
    role: "Google",
    emoji: "🔵",
    command: "gemini",
    loginHint: "Run `gemini` in a terminal and sign in.",
    build: ({ message, sessionId, model }) => ({
      args: withModel(
        [
          `--prompt=${message}`,
          "--output-format", "stream-json",
          "--approval-mode", "plan",
          "--skip-trust",
          ...(sessionId ? ["--resume", sessionId] : []),
        ],
        "--model",
        model
      ),
      stdin: "",
    }),
    parse: (event) => {
      if (event.type === "init") return { sessionId: event.session_id };
      if (event.type === "message" && event.role === "assistant") {
        return event.delta ? { delta: event.content } : { text: event.content };
      }
      if (event.type === "result" && event.status !== "success") {
        return { error: event.error?.message || "Gemini failed." };
      }
      return {};
    },
  },
  {
    id: "opencode",
    name: "OpenCode",
    role: "OpenCode",
    emoji: "🟣",
    command: "opencode",
    loginHint: "Run `opencode auth login` in a terminal.",
    build: ({ message, sessionId, model }) => ({
      args: withModel(
        ["run", "--format", "json", "--agent", "plan", ...(sessionId ? ["--session", sessionId] : [])],
        "--model",
        model
      ),
      stdin: message,
    }),
    parse: (event) => {
      const result = event.sessionID ? { sessionId: event.sessionID } : {};
      if (event.type === "text") result.text = event.part?.text;
      if (event.type === "error") {
        result.error = event.error?.data?.message || event.error?.name || "OpenCode failed.";
      }
      return result;
    },
  },
];

function findExecutable(command, searchPath = process.env.PATH || "") {
  for (const dir of searchPath.split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.join(dir, command);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {}
  }
  return null;
}

function detectAgents(searchPath) {
  return CLI_AGENTS.flatMap((agent) => {
    const executable = findExecutable(agent.command, searchPath);
    return executable ? [{ ...agent, executable }] : [];
  });
}

// Browsers always send Origin, so this stops other websites from driving the
// agents. Studio's proxy sends the adapter's own origin.
function isAllowedOrigin(origin, port = ADAPTER_PORT) {
  if (!origin) return true;
  try {
    const url = new URL(origin);
    return ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && url.port === String(port);
  } catch {
    return false;
  }
}

const resOk = (id, payload) => ({ type: "res", id, ok: true, payload: payload ?? {} });
const resErr = (id, code, message) => ({ type: "res", id, ok: false, error: { code, message } });
const sessionKeyFor = (agentId) => `agent:${agentId}:${MAIN_KEY}`;

function createGateway({ agents = detectAgents(), workspace = WORKSPACE, spawnProcess = spawn, claudeConfigDir = /** @type {string | undefined} */ (undefined) } = {}) {
  const agentsById = new Map(agents.map((agent) => [agent.id, agent]));
  const sessions = new Map();
  const activeRuns = new Map();
  const listeners = new Set();

  const broadcast = (event, payload) => {
    for (const send of listeners) send({ type: "event", event, payload });
  };

  const agentIdFromKey = (key) => (typeof key === "string" && key.startsWith("agent:") ? key.split(":")[1] : "");
  const agentForKey = (key) => agentsById.get(agentIdFromKey(key));

  const claudeSessions = createClaudeSessions({
    configDir: claudeConfigDir,
    onListChanged: () => broadcast("agents.changed", {}),
    onRunChanged: ({ id }, runId, phase) =>
      broadcast("agent", { runId, sessionKey: sessionKeyFor(id), stream: "lifecycle", data: { phase } }),
    onMessages: ({ id }) => broadcast("session.updated", { agentId: id }),
  });
  const claudeSessionForKey = (key) => claudeSessions.get(agentIdFromKey(key));
  const historyFor = (key) => {
    const session = claudeSessionForKey(key);
    return session ? claudeSessions.history(session) : sessions.get(key)?.history ?? [];
  };
  const activeRunIdFor = (key) => {
    const session = claudeSessionForKey(key);
    if (session) return session.runId;
    for (const [runId, run] of activeRuns) if (run.sessionKey === key) return runId;
    return null;
  };
  const isRunning = (runId) =>
    activeRuns.has(runId) || claudeSessions.list().some((session) => session.runId && session.runId === runId);

  const getSession = (key) => {
    if (!sessions.has(key)) {
      sessions.set(key, { history: [], cliSessionId: null, model: null, thinkingLevel: undefined, updatedAt: null });
    }
    return sessions.get(key);
  };

  const presence = () => {
    const recent = [
      ...[...sessions].map(([key, session]) => ({ key, updatedAt: session.updatedAt })),
      ...claudeSessions.list().map(({ id, updatedAt }) => ({ key: sessionKeyFor(id), updatedAt })),
    ].filter((entry) => entry.updatedAt);
    return {
      sessions: {
        recent,
        byAgent: [...agents, ...claudeSessions.list()].map((agent) => ({
          agentId: agent.id,
          recent: recent.filter((entry) => entry.key.startsWith(`agent:${agent.id}:`)),
        })),
      },
    };
  };

  function startRun({ agent, sessionKey, runId, message }) {
    const session = getSession(sessionKey);
    const { args, stdin } = agent.build({ message, sessionId: session.cliSessionId, model: session.model });
    // Own process group, so aborting also stops the tools the CLI started.
    const child = spawnProcess(agent.executable, args, {
      cwd: workspace,
      detached: true,
      stdio: ["pipe", "pipe", "pipe"],
    });

    let reply = "";
    let error = null;
    let stderr = "";
    let buffer = "";
    let aborted = false;
    let settled = false;

    const kill = (signal) => {
      try {
        process.kill(-child.pid, signal);
      } catch {}
    };
    const stop = () => {
      kill("SIGTERM");
      setTimeout(() => kill("SIGKILL"), 3000).unref();
    };
    const timeout = setTimeout(() => {
      error = "The agent took more than 10 minutes and was stopped.";
      stop();
    }, RUN_TIMEOUT_MS);

    const emit = (state, extra) => broadcast("chat", { runId, sessionKey, state, ...extra });
    const emitDelta = () => emit("delta", { message: { role: "assistant", content: reply } });

    const handleLine = (line) => {
      let event;
      try {
        event = JSON.parse(line);
      } catch {
        return;
      }
      if (!event || typeof event !== "object") return;
      const parsed = agent.parse(event);
      if (parsed.sessionId) session.cliSessionId = parsed.sessionId;
      if (parsed.error) error = String(parsed.error);
      if (typeof parsed.text === "string") {
        if (reply && !reply.endsWith("\n\n")) reply += "\n\n";
        reply += parsed.text;
        if (parsed.text) emitDelta();
      }
      if (parsed.delta) {
        reply += parsed.delta;
        emitDelta();
      }
    };

    const finish = (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (buffer.trim()) handleLine(buffer);
      activeRuns.delete(runId);
      session.updatedAt = Date.now();
      if (!error && code !== 0) error = stderr.trim().split("\n").pop() || `${agent.name} exited with code ${code}.`;
      if (aborted) {
        emit("aborted");
      } else if (error) {
        if (/\b401\b|unauthori[sz]ed|not logged in|authenticat/i.test(error)) error += ` ${agent.loginHint}`;
        emit("error", { errorMessage: `${agent.name}: ${error}` });
      } else {
        const content = reply.trim() || "(no text reply)";
        session.history.push({ role: "assistant", content, timestamp: Date.now() });
        emit("final", { stopReason: "end_turn", message: { role: "assistant", content } });
      }
      broadcast("presence", presence());
    };

    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      const lines = (buffer + chunk).split("\n");
      buffer = lines.pop();
      for (const line of lines) handleLine(line);
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => {
      stderr = (stderr + chunk).slice(-4000);
    });
    child.on("error", (err) => {
      error = err.message;
      finish(1);
    });
    child.on("close", finish);
    child.stdin.on("error", () => {});
    child.stdin.end(stdin);

    session.history.push({ role: "user", content: message, timestamp: Date.now() });
    session.updatedAt = Date.now();
    activeRuns.set(runId, {
      sessionKey,
      abort() {
        aborted = true;
        stop();
      },
    });
  }

  function abortRuns(matches) {
    let count = 0;
    for (const [runId, run] of activeRuns) {
      if (!matches(runId, run)) continue;
      run.abort();
      count += 1;
    }
    return count;
  }

  async function handleMethod(method, params, id) {
    const p = params || {};
    switch (method) {
      case "agents.list":
        return resOk(id, {
          defaultId: agents[0]?.id ?? "",
          mainKey: MAIN_KEY,
          agents: [...agents, ...claudeSessions.list()].map((agent) => ({
            id: agent.id,
            name: agent.name,
            workspace: agent.workspace ?? workspace,
            identity: { name: agent.name, emoji: agent.emoji ?? "🖥️" },
            role: agent.role,
          })),
        });

      case "chat.send": {
        if (claudeSessionForKey(p.sessionKey)) {
          return resErr(id, "read_only", "This session is open in a terminal. Reply to it there.");
        }
        const agent = agentForKey(p.sessionKey);
        if (!agent) return resErr(id, "not_found", "Agent not found.");
        const message = typeof p.message === "string" ? p.message.trim() : "";
        const runId = typeof p.idempotencyKey === "string" && p.idempotencyKey ? p.idempotencyKey : randomUUID();
        if (!message) return resOk(id, { status: "no-op", runId });
        if (activeRuns.has(runId)) return resOk(id, { status: "started", runId });
        if ([...activeRuns.values()].some((run) => run.sessionKey === p.sessionKey)) {
          return resErr(id, "busy", `${agent.name} is still working on the previous message.`);
        }
        startRun({ agent, sessionKey: p.sessionKey, runId, message });
        return resOk(id, { status: "started", runId });
      }

      case "chat.abort": {
        if (!p.runId && !p.sessionKey) return resOk(id, { ok: true, aborted: 0 });
        const aborted = abortRuns((runId, run) => (p.runId ? runId === p.runId : run.sessionKey === p.sessionKey));
        return resOk(id, { ok: true, aborted });
      }

      case "chat.history":
        return resOk(id, { sessionKey: p.sessionKey, messages: historyFor(p.sessionKey).slice(-(p.limit > 0 ? p.limit : 200)) });

      case "agent.wait": {
        const deadline = Date.now() + (typeof p.timeoutMs === "number" ? p.timeoutMs : 30000);
        while (isRunning(p.runId) && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        return resOk(id, { status: isRunning(p.runId) ? "running" : "done" });
      }

      case "sessions.list":
        return resOk(id, {
          sessions: [...agents, ...claudeSessions.list()]
            .filter((agent) => !p.agentId || agent.id === p.agentId)
            .map((agent) => {
            const key = sessionKeyFor(agent.id);
            const session = claudeSessions.get(agent.id) ?? sessions.get(key);
            return {
              key,
              agentId: agent.id,
              updatedAt: session?.updatedAt ?? null,
              activeRunId: activeRunIdFor(key),
              displayName: "Main",
              origin: { label: agent.name, provider: agent.id },
              model: session?.model || DEFAULT_MODEL,
              modelProvider: agent.id,
            };
          }),
        });

      case "sessions.preview": {
        const limit = typeof p.limit === "number" ? p.limit : 8;
        const maxChars = typeof p.maxChars === "number" ? p.maxChars : 240;
        const previews = (Array.isArray(p.keys) ? p.keys : []).map((key) => {
          const items = historyFor(key).slice(-limit).map((entry) => ({
            role: entry.role,
            text: entry.content.slice(0, maxChars),
            timestamp: entry.timestamp,
          }));
          return { key, status: items.length ? "ok" : "empty", items };
        });
        return resOk(id, { ts: Date.now(), previews });
      }

      case "sessions.patch": {
        if (!agentForKey(p.key)) return resErr(id, "not_found", "Session not found.");
        const session = getSession(p.key);
        if (p.model !== undefined) {
          // The office shows models as "provider/model"; "default" keeps the CLI's own choice.
          const model = typeof p.model === "string" ? p.model.trim() : "";
          session.model = !model || model.endsWith(DEFAULT_MODEL) ? null : model;
        }
        if (p.thinkingLevel !== undefined) session.thinkingLevel = p.thinkingLevel;
        return resOk(id, {
          ok: true,
          key: p.key,
          entry: { thinkingLevel: session.thinkingLevel },
          resolved: { model: session.model || DEFAULT_MODEL, modelProvider: agentForKey(p.key).id },
        });
      }

      case "sessions.reset":
        if (claudeSessionForKey(p.key)) return resErr(id, "read_only", "This session is open in a terminal.");
        abortRuns((_runId, run) => run.sessionKey === p.key);
        sessions.delete(p.key);
        return resOk(id, { ok: true });

      case "status":
        return resOk(id, presence());

      case "models.list":
        return resOk(id, { models: [{ id: DEFAULT_MODEL, name: "CLI default", provider: "local" }] });

      case "agents.files.get":
        return resOk(id, { file: { missing: true } });

      case "config.get":
        return resOk(id, {
          config: { gateway: { reload: { mode: "hot" } } },
          hash: "local-agents",
          exists: true,
          path: "",
        });

      case "exec.approvals.get":
        return resOk(id, {
          path: "",
          exists: true,
          hash: "local-agents",
          file: { version: 1, defaults: { security: "deny", ask: "off", autoAllowSkills: false }, agents: {} },
        });

      case "skills.status":
        return resOk(id, { skills: [] });
      case "cron.list":
        return resOk(id, { jobs: [] });
      case "wake":
        return resOk(id, { ok: true });

      default:
        return resErr(id, "unsupported_method", `Local agents do not support ${method}.`);
    }
  }

  return { agents, claudeSessions, handleMethod, listeners, stopAll: () => abortRuns(() => true) };
}

const METHODS = [
  "agents.list", "agents.files.get", "sessions.list", "sessions.preview", "sessions.patch",
  "sessions.reset", "chat.send", "chat.abort", "chat.history", "agent.wait", "status",
  "config.get", "exec.approvals.get", "skills.status", "models.list", "cron.list", "wake",
];

function startAdapter() {
  const gateway = createGateway();
  gateway.claudeSessions.start();
  if (gateway.agents.length === 0) {
    console.error("[local-agents] No supported agent CLI found (claude, codex, gemini, opencode).");
    process.exit(1);
  }

  const httpServer = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("Claw3D Local Agents Gateway Adapter\n");
  });
  const wss = new WebSocketServer({
    server: httpServer,
    verifyClient: ({ origin }) => isAllowedOrigin(origin),
  });

  wss.on("connection", (ws) => {
    let connected = false;
    let seq = 0;
    const send = (frame) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(frame));
    };
    const sendEvent = (frame) => send({ ...frame, seq: seq++ });
    const disconnect = () => gateway.listeners.delete(sendEvent);

    send({ type: "event", event: "connect.challenge", payload: { nonce: randomUUID() } });

    ws.on("message", async (raw) => {
      let frame;
      try {
        frame = JSON.parse(raw.toString("utf8"));
      } catch {
        return;
      }
      if (frame?.type !== "req" || typeof frame.id !== "string" || typeof frame.method !== "string") return;
      const { id, method, params } = frame;

      if (method === "connect") {
        connected = true;
        gateway.listeners.add(sendEvent);
        send(
          resOk(id, {
            type: "hello-ok",
            protocol: 3,
            adapterType: "openclaw",
            features: { methods: METHODS, events: ["chat", "agent", "presence", "agents.changed", "session.updated"] },
            snapshot: {
              health: {
                agents: gateway.agents.map((agent, index) => ({
                  agentId: agent.id,
                  name: agent.name,
                  isDefault: index === 0,
                })),
                defaultAgentId: gateway.agents[0].id,
              },
              sessionDefaults: { mainKey: MAIN_KEY },
            },
            auth: { role: "operator", scopes: ["operator.admin"] },
            policy: { tickIntervalMs: 30000 },
          })
        );
        return;
      }
      if (!connected) {
        send(resErr(id, "not_connected", "Send connect first."));
        return;
      }
      try {
        send(await gateway.handleMethod(method, params, id));
      } catch (error) {
        send(resErr(id, "internal_error", error instanceof Error ? error.message : "Internal error"));
      }
    });
    ws.on("close", disconnect);
    ws.on("error", disconnect);
  });

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      gateway.stopAll();
      process.exit(0);
    });
  }

  httpServer.listen(ADAPTER_PORT, "127.0.0.1", () => {
    console.log(`[local-agents] Listening on ws://localhost:${ADAPTER_PORT}`);
    console.log(`[local-agents] Agents: ${gateway.agents.map((agent) => agent.name).join(", ")}`);
    console.log(`[local-agents] Open Claude Code sessions: ${gateway.claudeSessions.list().length}`);
    console.log(`[local-agents] Workspace (read-only): ${WORKSPACE}`);
  });
}

if (require.main === module) {
  startAdapter();
}

module.exports = { CLI_AGENTS, createGateway, detectAgents, isAllowedOrigin, startAdapter };
