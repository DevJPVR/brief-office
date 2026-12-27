"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const readline = require("readline").promises;
const { FLAG, installAutostart, openPage, removeAutostart } = require("./autostart.js");
const { PORT, quitRunning, runInBackground } = require("./background.js");
const { ConnectorError, createConnector } = require("./core.js");

const POLL_INTERVAL_MS = 1000;
const inBackground = process.argv[2] === FLAG;
// Once installed, everything stays next to this file.
const dir = inBackground ? path.dirname(path.resolve(process.argv[1])) : path.join(os.homedir(), ".claw3d-building");
const configFile = path.join(dir, "config.json");
const page = `http://127.0.0.1:${PORT}`;

/** Used by the downloaded installer, which has already put Node.js and this file in place. */
async function install(site, code) {
  await quitRunning({ configFile });
  await createConnector({ configFile, log: () => {} }).start({ site, code });
  installAutostart({ dir, node: process.execPath, script: path.resolve(process.argv[1]) });
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const ready = await fetch(`${page}/state`, { signal: AbortSignal.timeout(1000) }).then((response) => response.ok, () => false);
    if (ready) {
      openPage(page);
      console.log(`\nPronto! Escolhe o que mostrar na página que se abriu: ${page}`);
      console.log("Arranca sozinho com o PC. Podes fechar esta janela.");
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new ConnectorError("O programa foi instalado, mas não arrancou. Reinicia o PC e abre outra vez o prédio.");
}

function remove() {
  removeAutostart();
  // Only what this program put there. Windows does not delete a program that is running, so that one may stay.
  for (const name of fs.readdirSync(dir)) {
    if (!/^(config\.json(\.tmp)?|connect\.cjs|arrancar\.ps1|erros\.log|node-[\w.-]+)$/.test(name)) continue;
    try {
      fs.rmSync(path.join(dir, name), { force: true });
    } catch {
      // Left behind, and harmless without the settings.
    }
  }
}

async function runInTerminal(args) {
  const chooseAgain = args.includes("--projetos");
  const [site, code] = args.filter((arg) => arg !== "--projetos");
  await quitRunning({ configFile });
  const terminal = readline.createInterface({ input: process.stdin, output: process.stdout });
  const connector = createConnector({
    configFile,
    // Without a terminal nobody can answer, and no answer means "do not share".
    ask: (question) => (process.stdin.isTTY ? terminal.question(question) : Promise.resolve("")),
    log: (text) => console.log(text),
  });

  let started = false;
  const quit = async () => {
    if (started) await connector.stop();
    console.log("\nSaíste do prédio. Até já!");
    process.exit(0);
  };
  terminal.on("SIGINT", quit);
  process.on("SIGINT", quit);
  process.on("SIGTERM", quit);

  await connector.start({ site, code, chooseAgain });
  started = true;
  console.log("\nLigado. Deixa esta janela aberta; Ctrl+C para sair.");
  console.log(`Para voltar a ligar: node ${path.basename(process.argv[1])}`);
  console.log(`Para mudar o que mostras: node ${path.basename(process.argv[1])} --projetos`);
  for (;;) {
    await connector.tick();
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "--instalar") return install(args[1], args[2]);
  if (!inBackground) return runInTerminal(args);
  const { leave } = await runInBackground({ configFile, remove, exit: () => process.exit(0) });
  process.on("SIGTERM", leave);
  process.on("SIGINT", leave);
}

main().catch((error) => {
  // The port is taken: another copy is already doing the work.
  if (error.code === "EADDRINUSE") process.exit(0);
  console.error(`\n${error instanceof ConnectorError ? error.message : (error.stack ?? error)}`);
  process.exit(1);
});
