// @vitest-environment node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { macInstaller, makeInstaller, windowsInstaller } from "../../apps/building/lib/installer";
import { createBuilding } from "../../apps/building/lib/service";
import { createMemoryStore } from "../../apps/building/lib/store";

const { runInBackground, quitRunning } = await import("../../apps/building/connector/background.js");
const { macPlist, windowsScript } = await import("../../apps/building/connector/autostart.js");

let dir: string;
let sent: Array<Array<{ name: string }>>;
let status: number;
let time: number;
let running: Awaited<ReturnType<typeof runInBackground>> | null;
const exit = vi.fn();
const remove = vi.fn();
const configFile = () => path.join(dir, "config.json");
const open = (cwd: string) =>
  fs.writeFileSync(
    path.join(dir, "sessions", `${process.pid}.json`),
    JSON.stringify({ pid: process.pid, sessionId: "11111111-2222-4333-8444-555555555555", cwd, kind: "interactive", status: "busy" }),
  );
const start = async (config: object = {}) => {
  fs.writeFileSync(configFile(), JSON.stringify({ site: "https://predio.example", token: "a.b.c", ...config }));
  running = await runInBackground({
    configFile: configFile(), claudeConfigDir: dir, port: 0, exit, remove, now: () => time,
    fetch: (async (_url: string, init: { body: string }) => {
      sent.push(JSON.parse(init.body).agents);
      return Response.json({}, { status });
    }) as unknown as typeof fetch,
  });
  return (running.server.address() as AddressInfo).port;
};
/** Plain HTTP, because fetch does not let a test choose Host and Origin. */
const call = (port: number, method: string, url: string, headers: Record<string, string> = {}, body = "") =>
  new Promise<{ status: number; text: string }>((resolve, reject) => {
    const request = http.request({ port, host: "127.0.0.1", method, path: url, headers }, (response) => {
      let text = "";
      response.on("data", (chunk) => (text += chunk)).on("end", () => resolve({ status: response.statusCode ?? 0, text }));
    });
    request.on("error", reject).end(body);
  });
const save = (port: number, body: object) =>
  call(port, "POST", "/save", { origin: `http://127.0.0.1:${port}` }, JSON.stringify(body));
const next = async () => {
  time += 60_000;
  await running!.tick();
  return sent.at(-1)!.map(({ name }) => name);
};

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "building-background-"));
  fs.mkdirSync(path.join(dir, "sessions"));
  sent = [];
  status = 200;
  time = 1_000_000;
  running = null;
  exit.mockClear();
  remove.mockClear();
});
afterEach(async () => {
  await running?.leave();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("background program", () => {
  it("shares_nothing_until_someone_chooses_and_then_includes_new_projects", async () => {
    open("/work/loja");
    const port = await start();
    expect(sent).toEqual([[]]);
    await save(port, { shareNew: true, projects: [{ path: "/work/loja", name: "Loja", visible: true }, { path: "/not/known", name: "X", visible: true }] });
    expect(await next()).toEqual(["Loja"]);
    expect(fs.readFileSync(configFile(), "utf8")).not.toContain("/not/known");
    open("/work/site-novo");
    expect(await next()).toEqual(["site-novo"]);
    open("/work/loja/.claude/worktrees/abc");
    expect(await next()).toEqual(["Loja"]);
    open(os.homedir());
    expect(await next()).toEqual(["Sem projeto"]);
  });

  it("keeps_hidden_projects_hidden_and_new_ones_out_when_asked", async () => {
    open("/work/segredo");
    const port = await start();
    await save(port, { shareNew: true, projects: [{ path: "/work/segredo", name: "", visible: false }] });
    expect(await next()).toEqual([]);
    await save(port, { shareNew: false, projects: [] });
    open("/work/outro");
    expect(await next()).toEqual([]);
  });

  it("continues_with_what_was_authorized_in_the_terminal", async () => {
    open("/work/loja");
    await start({ projects: { "/work/loja": { name: "Loja" } } });
    expect(sent[0]).toMatchObject([{ name: "Loja" }]);
  });

  it("sends_the_numbers_of_the_day_only_when_allowed", async () => {
    open("/work/loja");
    const project = path.join(dir, "projects", "p");
    fs.mkdirSync(project, { recursive: true });
    const answer = { type: "assistant", timestamp: new Date().toISOString(), message: { id: "m1", usage: { input_tokens: 7, output_tokens: 5 }, content: [] } };
    fs.writeFileSync(path.join(project, "11111111-2222-4333-8444-555555555555.jsonl"), `${JSON.stringify(answer)}\n`);
    const port = await start({ projects: { "/work/loja": { name: "Loja" } } });
    await next();
    expect(sent.at(-1)![0]).not.toHaveProperty("today");
    await save(port, { shareNew: false, shareToday: true, projects: [] });
    await next();
    expect(sent.at(-1)![0]).toMatchObject({ name: "Loja", today: { tokens: 12, tasks: 0, files: 0, commands: 0, minutes: 0 } });
    await save(port, { shareNew: false, shareToday: false, projects: [] });
    await next();
    expect(sent.at(-1)![0]).not.toHaveProperty("today");
  });

  it("pauses_and_stops_reporting_when_the_building_refuses", async () => {
    open("/work/loja");
    const port = await start({ projects: { "/work/loja": { name: "Loja" } } });
    await call(port, "POST", "/pause", { origin: `http://localhost:${port}` });
    expect(await next()).toEqual([]);
    status = 401;
    await next();
    const count = sent.length;
    await next();
    expect(sent).toHaveLength(count);
    expect(JSON.parse((await call(port, "GET", "/state")).text).ended).toBe(true);
  });

  it("refuses_other_sites_and_leaves_when_the_installer_asks", async () => {
    const port = await start();
    expect((await call(port, "GET", "/state", { host: "evil.example" })).status).toBe(403);
    expect((await call(port, "POST", "/save", { origin: "https://evil.example" }, "{}")).status).toBe(403);
    expect((await call(port, "POST", "/remove")).status).toBe(403);
    expect((await call(port, "GET", "/")).text).toContain("Os meus agentes");
    expect(remove).not.toHaveBeenCalled();
    await quitRunning({ configFile: configFile(), port });
    await vi.waitFor(() => expect(exit).toHaveBeenCalledOnce());
  });
});

describe("installers", () => {
  it("are_valid_and_the_mac_one_can_be_opened", async () => {
    const { file } = makeInstaller("mac", "https://predio.example", "abc-_1");
    const zip = path.join(dir, "i.zip");
    fs.writeFileSync(zip, Buffer.from(await file.arrayBuffer()));
    execFileSync("unzip", ["-q", zip, "-d", dir]);
    const script = path.join(dir, "Instalar agentes.command");
    expect(fs.statSync(script).mode & 0o111).toBe(0o111);
    execFileSync("sh", ["-n", script]);
    expect(windowsInstaller("https://predio.example", "abc")).not.toMatch(/[^\r]\n/);
  });

  it("refuse_anything_that_could_become_a_command", () => {
    for (const make of [macInstaller, windowsInstaller]) {
      expect(() => make('https://a.example";rm', "abc")).toThrow();
      expect(() => make("https://a.example", "abc&calc")).toThrow();
    }
  });

  it("escape_paths_in_autostart", () => {
    expect(macPlist({ node: "/U/a&b/node", script: "/s", log: "/l" })).toContain("/U/a&amp;b/node");
    expect(windowsScript({ node: "C:\\O'Brien\\node.exe", script: "C:\\O'Brien\\c.cjs" })).toContain("'C:\\O''Brien\\node.exe'");
  });
});

describe("numbers of the day in the building", () => {
  it("shows_valid_numbers_and_refuses_anything_else", async () => {
    const building = createBuilding({ store: createMemoryStore(), adminEmail: "" });
    const session = await building.login({ email: "a@x.example", name: "Ana", subject: "1" });
    const token = await building.claimConnectCode(await building.createConnectCode(session));
    const today = { tokens: 12, tasks: 1, files: 0, commands: 2, minutes: 3 };
    const agent = { id: "abcdef12", name: "Loja", status: "idle" };
    await building.report(token, { agents: [{ ...agent, today }] });
    expect((await building.view(session)).floors[0].agents[0].today).toEqual(today);
    for (const wrong of [null, "texto", { ...today, tokens: -1 }, { ...today, tokens: "segredo" }, { ...today, extra: 1 }, { tokens: 1 }]) {
      await expect(building.report(token, { agents: [{ ...agent, today: wrong }] })).rejects.toMatchObject({ status: 400 });
    }
    await building.report(token, { agents: [agent] });
    expect((await building.view(session)).floors[0].agents[0]).not.toHaveProperty("today");
  });
});

describe("installing again", () => {
  it("replaces_the_old_connection_of_the_same_computer", async () => {
    const building = createBuilding({ store: createMemoryStore(), adminEmail: "" });
    const session = await building.login({ email: "a@x.example", name: "Ana", subject: "1" });
    const pair = async (old?: string) => building.claimConnectCode(await building.createConnectCode(session), old);
    const others = [await pair(), await pair(), await pair(), await pair()];
    const old = await pair();
    const fresh = await pair(old);
    await expect(building.report(old, { agents: [] })).rejects.toMatchObject({ status: 401 });
    for (const token of [...others, fresh]) await building.report(token, { agents: [] });
    await pair("made.up.key");
  });
});
