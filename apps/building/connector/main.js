"use strict";

const os = require("os");
const path = require("path");
const readline = require("readline").promises;
const { ConnectorError, createConnector } = require("./core.js");

const POLL_INTERVAL_MS = 1000;

async function main() {
  const args = process.argv.slice(2);
  const chooseAgain = args.includes("--projetos");
  const [site, code] = args.filter((arg) => !arg.startsWith("--"));
  const terminal = readline.createInterface({ input: process.stdin, output: process.stdout });
  const connector = createConnector({
    configFile: path.join(os.homedir(), ".claw3d-building", "config.json"),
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

main().catch((error) => {
  console.error(`\n${error instanceof ConnectorError ? error.message : (error.stack ?? error)}`);
  process.exit(1);
});
