// Uses the real installer on a real Windows, against a test copy of the site.
const { chromium } = require("@playwright/test");
const { execFileSync, spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const SITE = "http://localhost:3100";
const PAGE = "http://127.0.0.1:47821";
const out = path.resolve("result");
// Accents and spaces in the user name are common, and break many installers.
const home = path.join(process.env.RUNNER_TEMP, "João Ávila");
const dir = path.join(home, ".claw3d-building");
const env = { ...process.env, USERPROFILE: home };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ok = (text) => console.log(`OK ${text}`);
const answers = (url) => fetch(url, { signal: AbortSignal.timeout(20_000) }).then((response) => response.ok, () => false);
const until = async (what, check, seconds = 60) => {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(500)) if (await check()) return;
  throw new Error(`Timed out: ${what}`);
};
const powershell = (command) =>
  execFileSync("powershell.exe", ["-NoProfile", "-Command", command], { env, encoding: "utf8" }).trim();
const RUN = "(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run').'com.claw3d.building'";

async function main() {
  fs.mkdirSync(out, { recursive: true });
  const session = "11111111-2222-4333-8444-555555555555";
  fs.mkdirSync(path.join(home, ".claude", "sessions"), { recursive: true });
  fs.mkdirSync(path.join(home, ".claude", "projects", "p"), { recursive: true });
  fs.writeFileSync(
    path.join(home, ".claude", "sessions", `${process.pid}.json`),
    JSON.stringify({ pid: process.pid, sessionId: session, cwd: "C:\\work\\loja", kind: "interactive", status: "busy", startedAt: Date.now() }),
  );
  const answer = { type: "assistant", timestamp: new Date().toISOString(), message: { id: "m1", usage: { input_tokens: 40, output_tokens: 2 }, content: [] } };
  fs.writeFileSync(path.join(home, ".claude", "projects", "p", `${session}.jsonl`), `${JSON.stringify(answer)}\n`);

  fs.writeFileSync(
    "apps/building/.env.local",
    ["ALLOWED_EMAIL_DOMAIN=example.com", "ADMIN_EMAIL=admin@example.com", "GOOGLE_CLIENT_ID=test", "GOOGLE_CLIENT_SECRET=test", "BUILDING_FAKE_GOOGLE_URL=http://localhost:3199"].join("\n"),
  );
  const log = fs.openSync(path.join(out, "site.log"), "w");
  for (const script of ["building", "building:login"]) spawn("npm", ["run", script], { shell: true, stdio: ["ignore", log, log] });
  await until("the test site", () => answers(SITE), 150);

  const browser = await chromium.launch({ channel: "msedge" });
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 900 }, locale: "pt-PT" })).newPage();
  page.setDefaultTimeout(45_000);
  try {
    await page.goto(SITE);
    await page.getByRole("link", { name: "Entrar com Google" }).click();
    await page.getByLabel("Nome").fill("Ana");
    await page.getByLabel("Email").fill("ana@example.com");
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.getByRole("button", { name: "Ligar os meus agentes" }).click();
    const button = page.getByRole("button", { name: "Descarregar para Windows" });
    await button.waitFor();
    await page.screenshot({ path: path.join(out, "site.png") });
    const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
    const file = path.join(home, download.suggestedFilename());
    await download.saveAs(file);
    ok(`downloaded ${download.suggestedFilename()}`);

    // Written to a file: the browser it opens would otherwise keep a pipe open.
    const output = path.join(out, "installer.txt");
    const handle = fs.openSync(output, "w");
    const started = Date.now();
    const run = spawnSync("cmd.exe", ["/d", "/s", "/c", `""${file}""`], {
      env, stdio: ["ignore", handle, handle], windowsVerbatimArguments: true, timeout: 180_000,
    });
    console.log(fs.readFileSync(output, "utf8").replace(/[^\n]*\r(?!\n)/g, "").trim());
    if (run.status !== 0) throw new Error(`The installer ended with ${run.status} ${run.error ?? ""}`);
    ok(`installed in ${Math.round((Date.now() - started) / 1000)} s`);

    const settings = await page.context().newPage();
    settings.on("dialog", (dialog) => dialog.accept());
    settings.on("pageerror", (error) => console.log("PAGE", error.message));
    await settings.goto(PAGE);
    await settings.getByRole("button", { name: "Começar a partilhar" }).waitFor();
    if ((await settings.getByLabel("Nome no prédio").inputValue()) !== "loja") throw new Error("Wrong project name.");
    await settings.screenshot({ path: path.join(out, "settings.png"), fullPage: true });
    await settings.getByRole("button", { name: "Começar a partilhar" }).click();
    await settings.getByText("Guardado.").waitFor();
    const agents = () =>
      page.evaluate(() => fetch("/api/building").then((response) => response.json()).then(({ floors }) => floors[0].agents));
    await until("the agent in the building", async () => (await agents())[0]?.today?.tokens === 42);
    const [{ name, status }] = await agents();
    if (name !== "loja" || status !== "working") throw new Error("Wrong agent.");
    ok("the agent and its numbers are in the building");

    const { localKey } = JSON.parse(fs.readFileSync(path.join(dir, "config.json"), "utf8"));
    await fetch(`${PAGE}/quit`, { method: "POST", headers: { "X-Local-Key": localKey } });
    await until("the program to stop", async () => !(await answers(`${PAGE}/state`)));
    // What Windows does when the person signs in.
    powershell(`(New-Object -ComObject WScript.Shell).Run(${RUN}, 0, $true)`);
    await until("the program to start again", () => answers(`${PAGE}/state`));
    const state = await (await fetch(`${PAGE}/state`)).json();
    if (!state.sharing || !state.projects[0].visible) throw new Error("The choices were lost.");
    ok("starts at sign-in, with the choices kept");

    await settings.goto(PAGE);
    await settings.getByRole("button", { name: "Remover deste PC" }).click();
    await settings.getByText("Removido.").waitFor();
    await until("the program to leave", async () => !(await answers(`${PAGE}/state`)));
    if (powershell(RUN)) throw new Error("It would still start at sign-in.");
    ok(`removed; left in the folder: ${fs.readdirSync(dir).join(", ") || "nothing"}`);
  } finally {
    await page.screenshot({ path: path.join(out, "end.png") }).catch(() => {});
    if (fs.existsSync(path.join(dir, "erros.log"))) console.log(fs.readFileSync(path.join(dir, "erros.log"), "utf8"));
    await browser.close();
  }
}

// Ends the test site too: the runner cleans up what is left.
main().then(() => process.exit(0), (error) => {
  console.error("FAILED", error);
  process.exit(1);
});
