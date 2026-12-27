// @vitest-environment node
import { describe, expect, it } from "vitest";

const { CLI_AGENTS, createGateway, isAllowedOrigin } = await import(
  "../../server/local-agents-gateway-adapter.js"
);

type Frame = { event: string; payload: Record<string, unknown> };

const fakeAgent = (script: string) => ({
  id: "fake",
  name: "Fake",
  role: "Test",
  emoji: "",
  command: "fake",
  executable: process.execPath,
  loginHint: "Sign in.",
  build: ({ message, sessionId }: { message: string; sessionId: string | null }) => ({
    args: ["-e", script, "--", sessionId ?? "new"],
    stdin: message,
  }),
  parse: (event: Record<string, unknown>) => event,
});

const setup = (script: string) => {
  const gateway = createGateway({ agents: [fakeAgent(script)], workspace: process.cwd() });
  const frames: Frame[] = [];
  gateway.listeners.add((frame: Frame) => frames.push(frame));
  const send = async (message: string, runId: string) => {
    const res = await gateway.handleMethod(
      "chat.send",
      { sessionKey: "agent:fake:main", message, idempotencyKey: runId },
      "1"
    );
    return res;
  };
  const wait = (runId: string) => gateway.handleMethod("agent.wait", { runId, timeoutMs: 4000 }, "2");
  const last = () => frames.filter((frame) => frame.event === "chat").at(-1)?.payload;
  return { gateway, send, wait, last };
};

const ECHO = `
  let input = "";
  process.stdin.on("data", (c) => (input += c)).on("end", () => {
    console.log(JSON.stringify({ sessionId: "s1" }));
    console.log("not json");
    console.log(JSON.stringify({ delta: process.argv[1] + ":" }));
    console.log(JSON.stringify({ delta: input }));
  });`;

describe("local-agents-gateway-adapter", () => {
  it("streams_a_reply_and_resumes_the_cli_session", async () => {
    const { gateway, send, wait, last } = setup(ECHO);
    await send("--hello $(id)", "r1");
    await wait("r1");
    expect(last()).toMatchObject({ state: "final", message: { content: "new:--hello $(id)" } });

    await send("again", "r2");
    await wait("r2");
    expect(last()).toMatchObject({ state: "final", message: { content: "s1:again" } });

    const history = await gateway.handleMethod("chat.history", { sessionKey: "agent:fake:main" }, "3");
    expect(history).toMatchObject({ ok: true, payload: { messages: { length: 4 } } });
  });

  it("reports_cli_failures_with_a_login_hint", async () => {
    const { send, wait, last } = setup(`console.error("401 Unauthorized"); process.exitCode = 1;`);
    await send("hi", "r1");
    await wait("r1");
    expect(last()).toMatchObject({ state: "error", errorMessage: "Fake: 401 Unauthorized Sign in." });
  });

  it("rejects_overlapping_messages_and_aborts_runs", async () => {
    const { gateway, send, wait, last } = setup("setInterval(() => {}, 1000)");
    await send("hi", "r1");
    await expect(send("again", "r2")).resolves.toMatchObject({ ok: false, error: { code: "busy" } });
    await gateway.handleMethod("chat.abort", { runId: "r1" }, "3");
    await wait("r1");
    expect(last()).toMatchObject({ state: "aborted" });
  });

  it("only_accepts_its_own_origin", () => {
    expect(isAllowedOrigin(undefined, 18789)).toBe(true);
    expect(isAllowedOrigin("http://localhost:18789", 18789)).toBe(true);
    expect(isAllowedOrigin("http://localhost:5173", 18789)).toBe(false);
    expect(isAllowedOrigin("https://evil.example", 18789)).toBe(false);
  });

  it("runs_every_cli_read_only", () => {
    const readOnly: Record<string, string> = {
      claude: "--tools Read,Grep,Glob",
      codex: 'sandbox_mode="read-only"',
      gemini: "--approval-mode plan",
      opencode: "--agent plan",
    };
    for (const agent of CLI_AGENTS) {
      for (const sessionId of [null, "s1"]) {
        const { args } = agent.build({ message: "hi", sessionId, model: null });
        expect(args.join(" ")).toContain(readOnly[agent.id]);
      }
    }
  });
});
