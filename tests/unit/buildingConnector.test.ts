// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createConnector } = await import("../../apps/building/connector/core.js");

const SITE = "https://predio.example";
const PRIVATE = "conversa-privada";
let dir: string;
let time: number;
let requests: Array<{ url: string; body: string; headers: Record<string, string> }>;
let answers: string[];
let logs: string[];
let reportStatus: number | "offline";

const sessionId = (index: number) => `1111111${index}-2222-4333-8444-555555555555`;
const configFile = () => path.join(dir, "config", "config.json");
const register = (index: number, cwd: string, status = "idle") => {
  // The registry is keyed by pid, and a session only counts while its pid is alive.
  const pid = [process.pid, process.ppid][index - 1];
  fs.writeFileSync(
    path.join(dir, "claude", "sessions", `${pid}.json`),
    JSON.stringify({ pid, sessionId: sessionId(index), cwd, kind: "interactive", name: PRIVATE, status, startedAt: index }),
  );
  const project = path.join(dir, "claude", "projects", `p${index}`);
  fs.mkdirSync(project, { recursive: true });
  fs.writeFileSync(
    path.join(project, `${sessionId(index)}.jsonl`),
    `${JSON.stringify({ type: "user", message: { content: PRIVATE } })}\n`,
  );
};
const connector = () =>
  createConnector({
    configFile: configFile(),
    claudeConfigDir: path.join(dir, "claude"),
    ask: async () => answers.shift() ?? "",
    log: (text: string) => logs.push(text),
    now: () => time,
    fetch: (async (url: string, init: { body: string; headers: Record<string, string> }) => {
      requests.push({ url, body: init.body, headers: init.headers });
      if (url.endsWith("/claim")) return Response.json({ token: "rita.key" });
      if (reportStatus === "offline") throw new TypeError("fetch failed");
      return Response.json({}, { status: reportStatus });
    }) as unknown as typeof fetch,
  });
const reports = () => requests.filter(({ url }) => url.endsWith("/api/report")).map(({ body }) => JSON.parse(body));

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "building-connector-"));
  fs.mkdirSync(path.join(dir, "claude", "sessions"), { recursive: true });
  time = 1_000_000;
  requests = [];
  answers = [];
  logs = [];
  reportStatus = 200;
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("building connector", () => {
  it("sends_only_the_chosen_name_and_status", async () => {
    register(1, "/work/cliente-secreto", "busy");
    answers = ["Site", "s"];
    const open = vi.spyOn(fs, "openSync");
    const program = connector();
    await program.start({ site: SITE, code: "abc" });
    await program.tick();
    expect(open.mock.calls.filter(([file]) => String(file).endsWith(".jsonl"))).toEqual([]);
    open.mockRestore();
    expect(reports()).toEqual([
      { agents: [{ id: expect.stringMatching(/^[a-f0-9]{16}$/), name: "Site", status: "working" }] },
    ]);
    const sent = JSON.stringify(requests);
    for (const text of ["cliente-secreto", sessionId(1), PRIVATE, dir]) expect(sent).not.toContain(text);
  });

  it("tells_when_an_agent_is_waiting_for_an_answer", async () => {
    register(1, "/work/shop", "busy");
    answers = ["Loja", "s"];
    const program = connector();
    await program.start({ site: SITE, code: "abc" });
    await program.tick();
    register(1, "/work/shop", "waiting");
    time += 6_000;
    await program.tick();
    expect(reports().map(({ agents: [{ status, waiting }] }) => [status, waiting])).toEqual([["working", undefined], ["idle", true]]);
  });

  it("shares_nothing_without_confirmation", async () => {
    register(1, "/work/shop");
    answers = ["Loja", "n"];
    await expect(connector().start({ site: SITE, code: "abc" })).rejects.toThrow("Nada foi partilhado");
    expect(reports()).toEqual([]);
  });

  it("keeps_new_projects_hidden_until_named", async () => {
    const program = connector();
    await program.start({ site: SITE, code: "abc" });
    register(1, "/work/shop");
    let answer: (name: string) => void = () => {};
    answers = { shift: () => new Promise<string>((resolve) => (answer = resolve)) } as unknown as string[];
    await program.tick();
    expect(reports()).toEqual([{ agents: [] }]);
    answer("Loja");
    await vi.waitFor(() => expect(fs.readFileSync(configFile(), "utf8")).toContain("Loja"));
    time += 5_000;
    await program.tick();
    expect(reports()[1].agents).toMatchObject([{ name: "Loja" }]);
  });

  it("separates_folders_with_the_same_name_and_numbers_sessions", async () => {
    register(1, "/a/site");
    register(2, "/b/site");
    answers = ["Site A", "", "s"];
    const program = connector();
    await program.start({ site: SITE, code: "abc" });
    await program.tick();
    expect(reports()[0].agents).toMatchObject([{ name: "Site A" }]);
    register(2, "/a/site");
    time += 5_000;
    await program.tick();
    expect(reports()[1].agents).toMatchObject([{ name: "Site A" }, { name: "Site A 2" }]);
  });

  it("sends_changes_every_5_seconds_and_a_heartbeat_every_60", async () => {
    register(1, "/work/shop");
    answers = ["Loja", "s"];
    const program = connector();
    await program.start({ site: SITE, code: "abc" });
    await program.tick();
    register(1, "/work/shop", "busy");
    time += 4_999;
    await program.tick();
    expect(reports()).toHaveLength(1);
    time += 1;
    await program.tick();
    expect(reports()).toHaveLength(2);
    time += 59_999;
    await program.tick();
    expect(reports()).toHaveLength(2);
    // A computer waking from sleep looks the same: much later, nothing changed.
    time += 8 * 3_600_000;
    await program.tick();
    expect(reports()).toHaveLength(3);
  });

  it("retries_without_network_and_stops_when_revoked", async () => {
    const program = connector();
    await program.start({ site: SITE, code: "abc" });
    reportStatus = "offline";
    await program.tick();
    time += 4_000;
    await program.tick();
    expect(reports()).toHaveLength(1);
    reportStatus = 200;
    time += 1_000;
    await program.tick();
    expect(logs.at(-1)).toContain("recuperada");
    reportStatus = 401;
    time += 60_000;
    await expect(program.tick()).rejects.toThrow("terminada");
  });

  it("reconnects_without_a_new_code_and_protects_the_key", async () => {
    register(1, "/work/shop");
    answers = ["Loja", "s"];
    await connector().start({ site: SITE, code: "abc" });
    expect(fs.statSync(configFile()).mode & 0o777).toBe(0o600);
    const again = connector();
    await again.start();
    await again.tick();
    expect(requests.at(-1)?.headers.Authorization).toBe("Bearer rita.key");
    expect(reports()[0].agents).toMatchObject([{ name: "Loja" }]);
  });

  it("rejects_unencrypted_sites_and_missing_pairing", async () => {
    await expect(connector().start({ site: "http://predio.example", code: "abc" })).rejects.toThrow("endereço");
    await expect(connector().start()).rejects.toThrow("Falta ligar");
    expect(requests).toEqual([]);
  });

  it("the_served_file_runs_inside_an_esm_project", () => {
    execFileSync("node", ["apps/building/scripts/prepare-public.mjs"]);
    fs.writeFileSync(path.join(dir, "package.json"), '{"type":"module"}');
    fs.copyFileSync("apps/building/public/connect.cjs", path.join(dir, "connect.cjs"));
    const result = spawnSync("node", ["connect.cjs"], { cwd: dir, env: { ...process.env, HOME: dir }, encoding: "utf8" });
    expect(result.stderr).toContain("Falta ligar este PC");
    expect(result.status).toBe(1);
  });
});
