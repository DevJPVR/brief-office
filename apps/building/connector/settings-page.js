"use strict";

/** The page, on this computer only, where people choose what the building sees. */
const settingsPage = (nonce) => `<!doctype html>
<html lang="pt">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Os meus agentes</title>
<style nonce="${nonce}">
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  body { margin: 0; padding: 32px 16px; background: #06110f; color: #fff; font: 16px/1.5 "Open Sans", system-ui, sans-serif; }
  main { max-width: 640px; margin: auto; }
  h1 { font-size: 24px; margin: 0 0 4px; }
  p { margin: 0 0 16px; color: #cfe0d8; }
  .card { background: #0a1d1a; border: 1px solid #24433c; border-radius: 14px; padding: 16px; margin: 0 0 16px; }
  .row { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; align-items: center; padding: 12px 0; border-top: 1px solid #24433c; }
  .row:first-child { border-top: 0; }
  .row small { grid-column: 2; color: #9db5ad; overflow-wrap: anywhere; }
  input[type=checkbox] { width: 20px; height: 20px; accent-color: #93da43; }
  input[type=text] { width: 100%; padding: 8px 10px; border-radius: 8px; border: 1px solid #437570; background: #06110f; color: #fff; font: inherit; }
  input[type=text]:disabled { opacity: .5; }
  label.new { display: flex; gap: 12px; align-items: flex-start; }
  button, a.button { display: inline-block; padding: 10px 16px; border-radius: 10px; border: 1px solid #437570; background: none; color: #fff; font: inherit; text-decoration: none; cursor: pointer; }
  button.main { background: #93da43; border-color: #93da43; color: #0f2925; font-weight: 700; }
  :focus-visible { outline: 2px solid #93da43; outline-offset: 2px; }
  a { color: #b4e979; }
  .actions { display: flex; flex-wrap: wrap; gap: 10px; }
  #status { min-height: 24px; margin: 16px 0; color: #b4e979; }
  footer { font-size: 14px; }
</style>
<main>
  <p><a href="/conversas">As minhas conversas</a> · <a href="/prs">Os meus PRs</a></p>
  <h1>Os meus agentes</h1>
  <p id="intro">A carregar…</p>
  <form id="form" hidden>
    <div class="card" id="projects"></div>
    <div class="card"><label class="new"><input type="checkbox" id="new"><span><strong>Mostrar projetos novos automaticamente</strong><br>
      <small>Aparecem com o nome da pasta. Desliga se as tuas pastas tiverem nomes de clientes ou de trabalho confidencial.</small></span></label></div>
    <div class="card"><label class="new"><input type="checkbox" id="today"><span><strong>Mostrar os números do dia</strong><br>
      <small>Os teus agentes falam deles na cobertura: tokens, pedidos, ficheiros alterados, comandos e tempo de trabalho. Só saem os números, contados neste PC.</small></span></label></div>
    <div class="actions"><button class="main" id="save"></button><button type="button" id="pause">Parar de partilhar</button><a class="button" id="site">Abrir o prédio</a></div>
  </form>
  <p id="status" role="status"></p>
  <footer><p>Os teus colegas vêem estes nomes, se cada agente está a trabalhar e, se deixares, os números do dia. As conversas e os ficheiros nunca saem deste PC.</p>
  <button type="button" id="remove">Remover deste PC</button></footer>
</main>
<script nonce="${nonce}">
  const $ = (id) => document.getElementById(id);
  const rows = new Map();
  let touched = false;
  const say = (text) => { $("status").textContent = text; };
  const post = async (route, body) => {
    const response = await fetch(route, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
    if (!response.ok) throw new Error();
  };
  const addRow = (project, checked) => {
    const row = document.createElement("div"); row.className = "row";
    const show = document.createElement("input"); show.type = "checkbox"; show.checked = checked; show.setAttribute("aria-label", "Mostrar " + project.name);
    const name = document.createElement("input"); name.type = "text"; name.maxLength = 36; name.value = project.name; name.disabled = !checked; name.setAttribute("aria-label", "Nome no prédio");
    const place = document.createElement("small"); place.textContent = project.path + (project.open ? " · aberto agora" : "");
    show.onchange = () => { name.disabled = !show.checked; touched = true; };
    name.oninput = () => { touched = true; };
    row.append(show, name, place); $("projects").append(row);
    rows.set(project.path, { show, name });
  };
  const load = async () => {
    let state;
    try { state = await (await fetch("/state")).json(); } catch { say("O programa não está a responder. Reinicia o PC ou instala outra vez a partir do site."); return; }
    const first = state.shareNew === null;
    if (rows.size === 0) $("projects").replaceChildren();
    for (const project of state.projects) if (!rows.has(project.path)) addRow(project, project.decided ? project.visible : first || state.shareNew);
    if (rows.size === 0) $("projects").textContent = "Ainda não há sessões do Claude Code abertas. Quando abrires uma, aparece aqui.";
    if (!touched) { $("new").checked = first || state.shareNew; $("today").checked = first || state.shareToday === true; }
    $("intro").textContent = state.ended ? "Esta ligação foi terminada. Para voltar, instala outra vez a partir do site."
      : state.sharing ? "Ligado. Arranca sozinho com o PC e podes fechar esta página."
      : "Ainda nada está a ser partilhado. Escolhe o que os teus colegas podem ver.";
    $("save").textContent = state.sharing ? "Guardar" : "Começar a partilhar";
    $("pause").hidden = !state.sharing;
    $("site").href = state.site || "#";
    $("form").hidden = Boolean(state.ended);
  };
  $("new").onchange = $("today").onchange = () => { touched = true; };
  $("form").onsubmit = async (event) => {
    event.preventDefault();
    try {
      await post("/save", { shareNew: $("new").checked, shareToday: $("today").checked, projects: [...rows].map(([path, row]) => ({ path, name: row.name.value, visible: row.show.checked })) });
      touched = false; await load(); say("Guardado. O prédio atualiza-se dentro de segundos.");
    } catch { say("Não consegui guardar. Tenta de novo."); }
  };
  $("pause").onclick = async () => { try { await post("/pause"); await load(); say("Paraste de partilhar."); } catch { say("Não consegui parar. Tenta de novo."); } };
  $("remove").onclick = async () => {
    if (!confirm("Remover o programa e as tuas escolhas deste PC? A tua conta no prédio mantém-se.")) return;
    try { await post("/remove"); document.querySelector("main").textContent = "Removido. Podes fechar esta página."; clearInterval(timer); } catch { say("Não consegui remover. Tenta de novo."); }
  };
  const timer = setInterval(load, 5000); load();
</script>
</html>`;

module.exports = { settingsPage };
