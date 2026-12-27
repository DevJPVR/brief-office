// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const { parseTranscriptLine } = await import("../../server/claude-sessions.js");
const { createGateway } = await import("../../server/local-agents-gateway-adapter.js");

const SESSION = "11111111-2222-4333-8444-555555555555";
const AGENT = `session-${SESSION}`;
const KEY = `agent:${AGENT}:main`;
let dir: string;

const line = (type: string, content: unknown, extra = {}) =>
  `${JSON.stringify({ type, message: { content }, timestamp: "2026-01-01T00:00:00Z", ...extra })}\n`;
const transcript = () => path.join(dir, "projects", "-work-shop", `${SESSION}.jsonl`);
const register = (status: string, extra = {}) =>
  fs.writeFileSync(
    path.join(dir, "sessions", `${process.pid}.json`),
    JSON.stringify({
      pid: process.pid, sessionId: SESSION, cwd: "/work/shop", kind: "interactive",
      name: "Fix cart", status, updatedAt: 5, ...extra,
    })
  );

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "claude-sessions-"));
  fs.mkdirSync(path.join(dir, "sessions"));
  fs.mkdirSync(path.join(dir, "projects", "-work-shop"), { recursive: true });
  fs.writeFileSync(transcript(), line("user", "olá"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const setup = () => {
  const gateway = createGateway({ agents: [], workspace: dir, claudeConfigDir: dir });
  const events: Array<{ event: string; payload: { data?: { phase: string } } }> = [];
  gateway.listeners.add((frame: (typeof events)[number]) => events.push(frame));
  const call = async (method: string, params = {}) => {
    const res = (await gateway.handleMethod(method, params, "1")) as Record<string, unknown>;
    return (res.ok ? res.payload : res) as Record<string, never>;
  };
  return { gateway, events, call, poll: gateway.claudeSessions.poll };
};

describe("claude-sessions", () => {
  it("shows_open_sessions_and_removes_closed_ones", async () => {
    register("idle");
    const { call, poll, events } = setup();
    poll();
    expect(await call("agents.list")).toMatchObject({
      agents: [{ id: AGENT, name: "shop", role: "Claude Code", workspace: "/work/shop" }],
    });
    fs.rmSync(path.join(dir, "sessions", `${process.pid}.json`));
    poll();
    expect(await call("agents.list")).toMatchObject({ agents: [] });
    expect(events.map((frame) => frame.event)).toEqual(["agents.changed", "agents.changed"]);
  });

  it("ignores_background_runs_and_unsafe_ids", async () => {
    const { call, poll } = setup();
    register("busy", { kind: "print" });
    poll();
    expect(await call("agents.list")).toMatchObject({ agents: [] });
    register("busy", { sessionId: "../../etc/passwd" });
    poll();
    expect(await call("agents.list")).toMatchObject({ agents: [] });
  });

  it("follows_work_and_new_messages", async () => {
    register("idle");
    const { call, poll, events } = setup();
    poll();
    events.length = 0;

    register("busy");
    const reply = Buffer.from(line("assistant", [{ type: "text", text: "Está feito" }]));
    const cut = reply.indexOf(Buffer.from("á")) + 1;
    fs.appendFileSync(transcript(), reply.subarray(0, cut));
    poll();
    expect(events).toMatchObject([{ event: "agent", payload: { data: { phase: "start" } } }]);
    const { sessions } = (await call("sessions.list")) as unknown as { sessions: Array<{ activeRunId: string }> };
    expect(sessions[0].activeRunId).toContain(AGENT);

    fs.appendFileSync(transcript(), reply.subarray(cut));
    register("idle");
    poll();
    expect(events.slice(1)).toMatchObject([
      { event: "agent", payload: { data: { phase: "end" } } },
      { event: "session.updated", payload: { agentId: AGENT } },
    ]);
    expect(await call("chat.history", { sessionKey: KEY })).toMatchObject({
      messages: [{ role: "user", content: "olá" }, { role: "assistant", content: "Está feito" }],
    });
    expect(await call("sessions.list")).toMatchObject({ sessions: [{ activeRunId: null }] });
  });

  it("does_not_accept_messages_for_a_session", async () => {
    register("idle");
    const { call, poll } = setup();
    poll();
    expect(await call("chat.send", { sessionKey: KEY, message: "hi" })).toMatchObject({
      ok: false,
      error: { code: "read_only" },
    });
  });

  it("keeps_only_text_written_by_the_user_or_claude", () => {
    expect(parseTranscriptLine(line("user", "real"))).toMatchObject({ role: "user", content: "real" });
    expect(parseTranscriptLine(line("user", [{ type: "tool_result", content: "secret" }]))).toBeNull();
    expect(parseTranscriptLine(line("user", "x", { isMeta: true }))).toBeNull();
    expect(parseTranscriptLine(line("assistant", [{ type: "text", text: "x" }], { isSidechain: true }))).toBeNull();
    expect(parseTranscriptLine(line("user", "<command-name>/clear</command-name>"))).toBeNull();
    expect(parseTranscriptLine("{broken")).toBeNull();
  });
});
