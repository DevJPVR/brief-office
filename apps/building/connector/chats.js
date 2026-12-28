"use strict";

// The conversations of the sessions open on this computer, for its own user to
// read here. Nothing in this file is ever sent to the building.

const { createClaudeSessions } = require("../../../server/claude-sessions.js");

const MAX_SHOWN = 200;
/** After this long without anyone reading, conversations leave the memory. */
const FORGET_MS = 60_000;

/** @param {{ configDir?: string, now?: () => number }} [options] */
function createChats({ configDir, now = Date.now } = {}) {
  /** @type {ReturnType<typeof createClaudeSessions> | null} */
  let sessions = null;
  let usedAt = 0;

  const open = () => {
    usedAt = now();
    sessions ??= createClaudeSessions({ configDir });
    sessions.poll();
    return sessions;
  };
  const statusOf = ({ waiting, runId }) => (waiting ? "waiting" : runId ? "working" : "idle");

  return {
    list: () => open().list().map((session) => ({ id: session.id, name: session.name, status: statusOf(session) })),

    /** Without messages when nothing changed since `version`. */
    read(id, version) {
      const all = open();
      const session = all.get(id);
      if (!session) return null;
      const messages = all.history(session);
      const last = messages.at(-1);
      const current = `${messages.length}.${last?.timestamp ?? 0}.${last?.content.length ?? 0}`;
      return { version: current, ...(current === version ? {} : { messages: messages.slice(-MAX_SHOWN) }) };
    },

    forget() {
      if (sessions && now() - usedAt > FORGET_MS) sessions = null;
    },
    isOpen: () => sessions !== null,
  };
}

module.exports = { createChats };
