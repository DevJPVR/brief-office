"use strict";

// Follows the interactive Claude Code sessions open on this machine by reading
// Claude Code's own files. Strictly read-only: it never writes to or signals a
// session. The file format is internal to Claude Code, so anything unexpected
// is skipped rather than treated as an error.

const fs = require("fs");
const os = require("os");
const path = require("path");

const POLL_INTERVAL_MS = 1000;
const MAX_INITIAL_BYTES = 4 * 1024 * 1024;
const MAX_MESSAGES = 400;
const MAX_MESSAGE_CHARS = 20000;
const SESSION_ID = /^[0-9a-f-]{36}$/i;
// Text that Claude Code stores as user messages but the user did not write.
const INJECTED_TEXT = /^(<(command-|local-command|bash-|task-notification|system-reminder)|\[Request interrupted)/;

const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

function parseTranscriptLine(line) {
  let record;
  try {
    record = JSON.parse(line);
  } catch {
    return null;
  }
  if (!record || (record.type !== "user" && record.type !== "assistant")) return null;
  if (record.isSidechain || record.isMeta || record.isCompactSummary) return null;
  const content = record.message?.content;
  let text = "";
  if (typeof content === "string") text = content;
  else if (Array.isArray(content)) {
    text = content
      .filter((block) => block?.type === "text" && typeof block.text === "string")
      .map((block) => block.text)
      .join("\n\n");
  }
  if (record.type === "user") text = text.replace(/<\/?pasted_content[^>]*>/g, "");
  text = text.trim();
  if (!text || (record.type === "user" && INJECTED_TEXT.test(text))) return null;
  const timestamp = Date.parse(record.timestamp);
  return {
    role: record.type,
    content: text.slice(0, MAX_MESSAGE_CHARS),
    ...(Number.isFinite(timestamp) ? { timestamp } : {}),
  };
}

function createTranscriptReader(file) {
  const messages = [];
  let offset = null;
  let partial = Buffer.alloc(0);

  // Returns true when new messages were read.
  const read = () => {
    const { size } = fs.statSync(file);
    let skipFirstLine = false;
    if (offset === null || size < offset) {
      messages.length = 0;
      partial = Buffer.alloc(0);
      offset = Math.max(0, size - MAX_INITIAL_BYTES);
      skipFirstLine = offset > 0;
    }
    if (size === offset) return false;
    const chunk = Buffer.alloc(size - offset);
    const fd = fs.openSync(file, "r");
    let bytes;
    try {
      bytes = fs.readSync(fd, chunk, 0, chunk.length, offset);
    } finally {
      fs.closeSync(fd);
    }
    offset += bytes;
    // Split on bytes, so a character cut in half by the read is not corrupted.
    const data = Buffer.concat([partial, chunk.subarray(0, bytes)]);
    const end = data.lastIndexOf(10) + 1;
    partial = data.subarray(end);
    const lines = data.subarray(0, end).toString("utf8").split("\n");
    if (skipFirstLine) lines.shift();
    const added = lines.map(parseTranscriptLine).filter(Boolean);
    messages.push(...added);
    if (messages.length > MAX_MESSAGES) messages.splice(0, messages.length - MAX_MESSAGES);
    return added.length > 0;
  };

  return { messages, read };
}

/** @param {{ configDir?: string, readMessages?: boolean, onListChanged?: Function, onRunChanged?: Function, onMessages?: Function }} [options] */
function createClaudeSessions({
  configDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"),
  // When false, conversation files are never opened.
  readMessages = true,
  onListChanged = () => {},
  onRunChanged = () => {},
  onMessages = () => {},
} = {}) {
  const sessions = new Map();

  const findTranscript = (sessionId) => {
    const projects = path.join(configDir, "projects");
    for (const dir of fs.readdirSync(projects)) {
      const file = path.join(projects, dir, `${sessionId}.jsonl`);
      if (fs.existsSync(file)) return file;
    }
    return null;
  };

  const readRegistry = () => {
    const dir = path.join(configDir, "sessions");
    let files;
    try {
      files = fs.readdirSync(dir).filter((file) => /^\d+\.json$/.test(file));
    } catch {
      return [];
    }
    return files
      .flatMap((file) => {
        try {
          const entry = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
          const valid =
            entry.kind === "interactive" &&
            SESSION_ID.test(entry.sessionId) &&
            typeof entry.cwd === "string" &&
            isAlive(entry.pid);
          return valid ? [entry] : [];
        } catch {
          return []; // The session may be rewriting or removing its file.
        }
      })
      .sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0));
  };

  const poll = () => {
    const seen = new Set();
    let listChanged = false;

    const entries = readRegistry();
    for (const entry of entries) {
      const id = `session-${entry.sessionId}`;
      if (seen.has(id)) continue;
      seen.add(id);
      let session = sessions.get(id);
      const isNew = !session;
      if (isNew) {
        session = { id, reader: null, runId: null };
        sessions.set(id, session);
      }
      // The office nameplate only fits the first word, so lead with the project folder.
      const folder = path.basename(entry.cwd) || entry.cwd;
      const sharesFolder = entries.some((other) => other !== entry && other.cwd === entry.cwd);
      const name = sharesFolder && entry.name ? `${folder} (${entry.name})` : folder;
      const role = "Claude Code";
      if (isNew || session.name !== name || session.role !== role) listChanged = true;
      Object.assign(session, { name, role, workspace: entry.cwd, updatedAt: entry.updatedAt ?? null });
      // Stopped until its user answers, for example to allow a command.
      session.waiting = entry.status === "waiting";

      let hasNewMessages = false;
      try {
        if (readMessages && !session.reader) {
          const file = findTranscript(entry.sessionId);
          if (file) session.reader = createTranscriptReader(file);
        }
        hasNewMessages = session.reader?.read() ?? false;
      } catch {
        session.reader = null;
      }

      const busy = entry.status === "busy";
      if (busy && !session.runId) {
        session.runId = `${id}:${Date.now()}`;
        if (!isNew) onRunChanged(session, session.runId, "start");
      } else if (!busy && session.runId) {
        const { runId } = session;
        session.runId = null;
        onRunChanged(session, runId, "end");
      }
      if (hasNewMessages && !isNew) onMessages(session);
    }

    for (const id of sessions.keys()) {
      if (seen.has(id)) continue;
      sessions.delete(id);
      listChanged = true;
    }
    if (listChanged) onListChanged();
  };

  const history = (session) => {
    const messages = session.reader?.messages ?? [];
    const last = messages.at(-1);
    if (session.runId || last?.role !== "user") return [...messages];
    // Studio takes a recent, unanswered user message as a sign of a running
    // agent. This session is idle, so leave out the time that suggests it.
    return [...messages.slice(0, -1), { role: last.role, content: last.content }];
  };

  return {
    list: () => [...sessions.values()],
    get: (id) => sessions.get(id),
    history,
    poll,
    start() {
      poll();
      const timer = setInterval(poll, POLL_INTERVAL_MS);
      return () => clearInterval(timer);
    },
  };
}

module.exports = { createClaudeSessions, parseTranscriptLine };
