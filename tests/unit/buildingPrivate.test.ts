// @vitest-environment node
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { runInBackground } = await import("../../apps/building/connector/background.js");
const { createChats } = await import("../../apps/building/connector/chats.js");
const { createPulls } = await import("../../apps/building/connector/pulls.js");

const ID = "11111111-2222-4333-8444-555555555555";
const PAGE = { "x-local-page": "1" };
let dir: string;
let sent: string[];
let running: Awaited<ReturnType<typeof runInBackground>> | null;
const runGh = vi.fn<(args: string[], input?: string) => Promise<string>>();

const say = (type: string, text: string) =>
  fs.appendFileSync(
    path.join(dir, "projects", "loja", `${ID}.jsonl`),
    `${JSON.stringify({ type, timestamp: "2026-01-07T10:00:00Z", message: { content: text } })}\n`,
  );
const start = async () => {
  const configFile = path.join(dir, "config.json");
  fs.writeFileSync(configFile, JSON.stringify({ site: "https://predio.example", token: "a.b.c", sharing: true, shareNew: true, shareToday: true }));
  running = await runInBackground({
    configFile, claudeConfigDir: dir, port: 0, exit: () => {}, remove: () => {}, runGh,
    fetch: (async (_url: string, init: { body: string }) => {
      sent.push(init.body);
      return Response.json({});
    }) as unknown as typeof fetch,
  });
  return (running.server.address() as AddressInfo).port;
};
const call = (port: number, url: string, headers: Record<string, string> = PAGE, body?: object) =>
  new Promise<{ status: number; text: string }>((resolve, reject) => {
    const request = http.request({ port, host: "127.0.0.1", method: body ? "POST" : "GET", path: url, headers }, (response) => {
      let text = "";
      response.on("data", (chunk) => (text += chunk)).on("end", () => resolve({ status: response.statusCode ?? 0, text }));
    });
    request.on("error", reject).end(body && JSON.stringify(body));
  });

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "building-private-"));
  fs.mkdirSync(path.join(dir, "sessions"));
  fs.mkdirSync(path.join(dir, "projects", "loja"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "sessions", `${process.pid}.json`),
    JSON.stringify({ pid: process.pid, sessionId: ID, cwd: "/work/loja", kind: "interactive", status: "waiting", startedAt: 1 }),
  );
  say("user", "conversa secreta");
  sent = [];
  running = null;
  runGh.mockReset();
});
afterEach(async () => {
  await running?.leave();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("conversations on this computer", () => {
  it("are_read_here_and_never_sent_to_the_building", async () => {
    const port = await start();
    const { sessions } = JSON.parse((await call(port, "/conversas/lista")).text);
    expect(sessions).toEqual([{ id: `session-${ID}`, name: "loja", status: "waiting" }]);
    const url = `/conversas/ler?id=session-${ID}`;
    const first = JSON.parse((await call(port, url)).text);
    expect(first.messages).toMatchObject([{ role: "user", content: "conversa secreta" }]);
    expect(JSON.parse((await call(port, `${url}&version=${first.version}`)).text)).toEqual({ version: first.version });
    say("assistant", "resposta");
    expect(JSON.parse((await call(port, `${url}&version=${first.version}`)).text).messages).toHaveLength(2);
    await running!.leave();
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.join()).not.toMatch(/secreta|resposta|1111/);
  });

  it("are_only_given_to_the_page_of_this_program", async () => {
    const port = await start();
    for (const url of ["/conversas/lista", `/conversas/ler?id=session-${ID}`, "/prs/lista", "/prs/ler?repo=a/b&number=1"]) {
      expect((await call(port, url, {})).status).toBe(403);
      expect((await call(port, url, { ...PAGE, host: "evil.example" })).status).toBe(403);
    }
    expect((await call(port, "/prs/responder", { origin: "https://evil.example" }, {})).status).toBe(403);
    expect(runGh).not.toHaveBeenCalled();
    expect((await call(port, "/conversas/ler?id=../../etc")).status).toBe(404);
  });

  it("leave_the_memory_when_nobody_reads", () => {
    let time = 0;
    const chats = createChats({ configDir: dir, now: () => time });
    chats.forget();
    expect(chats.isOpen()).toBe(false);
    chats.list();
    time = 60_000;
    chats.forget();
    expect(chats.isOpen()).toBe(true);
    time += 1;
    chats.forget();
    expect(chats.isOpen()).toBe(false);
  });

  it("have_pages_whose_code_is_valid", async () => {
    const port = await start();
    for (const url of ["/", "/conversas", "/prs"]) {
      const { status, text } = await call(port, url, {});
      expect(status).toBe(200);
      const code = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(text)![1];
      expect(() => new Function(code)).not.toThrow();
    }
  });
});

describe("pull requests", () => {
  const head = "a".repeat(40);
  it("are_reviewed_at_the_commit_that_was_read", async () => {
    runGh.mockResolvedValue("");
    await createPulls({ run: runGh }).review({ repo: "empresa/loja", number: 7, head, event: "REQUEST_CHANGES", body: " Falta um teste " });
    expect(runGh.mock.calls[0][0]).toContain("repos/empresa/loja/pulls/7/reviews");
    expect(JSON.parse(runGh.mock.calls[0][1]!)).toEqual({ commit_id: head, event: "REQUEST_CHANGES", body: "Falta um teste" });
  });

  it("refuse_anything_that_is_not_a_pull_request", async () => {
    const pulls = createPulls({ run: runGh });
    for (const [repo, number] of [["--help/x", 1], ["a/b/c", 1], ["a/../b", 1], ["a/b", "1;ls"], ["a/b", 0], [null, 1]]) {
      await expect(pulls.read(repo, number)).rejects.toMatchObject({ reason: "invalid" });
    }
    const valid = { repo: "a/b", number: 1, head, event: "COMMENT", body: "x" };
    for (const wrong of [{ body: " " }, { event: "MERGE" }, { head: "main" }]) {
      await expect(pulls.review({ ...valid, ...wrong })).rejects.toMatchObject({ reason: "invalid" });
    }
    expect(runGh).not.toHaveBeenCalled();
  });

  it("say_what_is_missing_on_this_computer", async () => {
    const { PullsError } = await import("../../apps/building/connector/pulls.js");
    runGh.mockRejectedValue(new PullsError("login"));
    const port = await start();
    expect(await call(port, "/prs/lista")).toEqual({ status: 400, text: '{"reason":"login"}' });
  });
});
