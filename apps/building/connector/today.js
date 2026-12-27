"use strict";

// Counts what each session did today from Claude Code's own records. Only
// numbers come out of here: no text, file name or command is kept.

const fs = require("fs");
const path = require("path");

const CHUNK_BYTES = 4 * 1024 * 1024;
/** Long records are read over several calls, so the computer never notices. */
const MAX_BYTES_PER_CALL = 16 * 1024 * 1024;
const FILE_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const COMMAND_TOOLS = new Set(["Bash", "PowerShell"]);
// Stored as user messages, but not written by the user.
const NOT_A_REQUEST = /^(<(command-|local-command|bash-|task-notification|system-reminder)|\[Request interrupted)/;

const dayOf = (time) => {
  const date = new Date(time);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
};

function createFileCounter(file, isMain) {
  let day = "";
  let offset = 0;
  let partial = Buffer.alloc(0);
  let tokens = new Map();
  let files = new Set();
  let commands = new Set();
  let tasks = 0;
  let milliseconds = 0;

  const reset = () => {
    offset = 0;
    partial = Buffer.alloc(0);
    tokens = new Map();
    files = new Set();
    commands = new Set();
    tasks = 0;
    milliseconds = 0;
  };

  const count = (line) => {
    let record;
    try {
      record = JSON.parse(line);
    } catch {
      return;
    }
    if (!record?.timestamp || dayOf(record.timestamp) !== day) return;
    const { message } = record;
    if (record.type === "assistant" && message) {
      const usage = message.usage ?? {};
      // One answer is stored in several lines that repeat its usage. Text read again from the cache is left out.
      if (message.id) {
        const used = (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.output_tokens ?? 0);
        tokens.set(message.id, Math.max(tokens.get(message.id) ?? 0, used));
      }
      for (const block of Array.isArray(message.content) ? message.content : []) {
        if (block?.type !== "tool_use") continue;
        if (COMMAND_TOOLS.has(block.name)) commands.add(block.id);
        const target = block.input?.file_path ?? block.input?.notebook_path;
        if (FILE_TOOLS.has(block.name) && target) files.add(target);
      }
    } else if (record.type === "system" && record.subtype === "turn_duration") {
      if (isMain) milliseconds += record.durationMs || 0;
    } else if (record.type === "user" && isMain && !record.isMeta && !record.isSidechain && !record.isCompactSummary) {
      const content = message?.content;
      const text = typeof content === "string" ? content : content?.find?.((block) => block?.type === "text")?.text;
      if (text?.trim() && !NOT_A_REQUEST.test(text.trim())) tasks += 1;
    }
  };

  return (now) => {
    const { size, mtimeMs } = fs.statSync(file);
    if (day !== dayOf(now) || size < offset) {
      reset();
      day = dayOf(now);
    }
    if (size > offset && dayOf(mtimeMs) === day) {
      const handle = fs.openSync(file, "r");
      try {
        for (let read = 0; read < MAX_BYTES_PER_CALL && offset < size; ) {
          const chunk = Buffer.alloc(Math.min(CHUNK_BYTES, size - offset));
          const bytes = fs.readSync(handle, chunk, 0, chunk.length, offset);
          if (bytes === 0) break;
          offset += bytes;
          read += bytes;
          const data = Buffer.concat([partial, chunk.subarray(0, bytes)]);
          const end = data.lastIndexOf(10) + 1;
          partial = data.subarray(end);
          for (const line of data.subarray(0, end).toString("utf8").split("\n")) if (line) count(line);
        }
      } finally {
        fs.closeSync(handle);
      }
    }
    return { tokens, files, commands, tasks, milliseconds };
  };
}

/** Returns a function that gives today's numbers of a session, or null when it has none. */
function createTodayCounter(configDir) {
  const counters = new Map();
  const projects = path.join(configDir, "projects");

  const findFiles = (sessionId) => {
    for (const name of fs.readdirSync(projects)) {
      const main = path.join(projects, name, `${sessionId}.jsonl`);
      if (!fs.existsSync(main)) continue;
      const helpers = path.join(projects, name, sessionId, "subagents");
      const extra = fs.existsSync(helpers) ? fs.readdirSync(helpers).filter((file) => file.endsWith(".jsonl")) : [];
      return [main, ...extra.map((file) => path.join(helpers, file))];
    }
    return [];
  };

  return (sessionId, now) => {
    const total = { tokens: 0, tasks: 0, commands: 0, minutes: 0 };
    const files = new Set();
    let milliseconds = 0;
    try {
      findFiles(sessionId).forEach((file, index) => {
        if (!counters.has(file)) counters.set(file, createFileCounter(file, index === 0));
        const part = counters.get(file)(now);
        for (const used of part.tokens.values()) total.tokens += used;
        for (const name of part.files) files.add(name);
        total.tasks += part.tasks;
        total.commands += part.commands.size;
        milliseconds += part.milliseconds;
      });
    } catch {
      return null; // The records are internal to Claude Code and may change at any time.
    }
    total.minutes = Math.round(milliseconds / 60_000);
    const today = { ...total, files: files.size };
    return Object.values(today).some((value) => value > 0) ? today : null;
  };
}

module.exports = { createTodayCounter };
