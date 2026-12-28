"use strict";

// Pages with what is only for the person at this computer. They come from this
// program and talk only to it. All text goes in as text, never as HTML.

const page = (nonce, { title, intro, body, script }) => `<!doctype html>
<html lang="pt">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${title}</title>
<style nonce="${nonce}">
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  body { margin: 0; padding: 24px 16px; background: #06110f; color: #fff; font: 16px/1.5 "Open Sans", system-ui, sans-serif; }
  main { max-width: 960px; margin: auto; }
  h1 { font-size: 24px; margin: 16px 0 4px; }
  h2 { font-size: 18px; margin: 24px 0 8px; overflow-wrap: anywhere; }
  p { margin: 0 0 16px; color: #cfe0d8; }
  small { color: #9db5ad; }
  nav { display: flex; flex-wrap: wrap; gap: 16px; }
  a { color: #b4e979; }
  a[aria-current] { color: #fff; font-weight: 700; text-decoration: none; }
  button { padding: 8px 14px; border-radius: 10px; border: 1px solid #437570; background: none; color: #fff; font: inherit; text-align: left; cursor: pointer; }
  button.main, button[aria-pressed=true] { background: #0d423a; border-color: #93da43; }
  button:disabled { opacity: .5; }
  :focus-visible { outline: 2px solid #93da43; outline-offset: 2px; }
  .actions { display: flex; flex-wrap: wrap; gap: 10px; margin: 0 0 16px; }
  .list { display: grid; gap: 8px; }
  .list small { display: block; }
  .text { white-space: pre-wrap; overflow-wrap: anywhere; }
  .message { background: #0a1d1a; border: 1px solid #24433c; border-radius: 14px; padding: 12px 16px; margin: 0 0 12px; }
  .message.mine { background: #0d423a; margin-left: 10%; }
  textarea { width: 100%; padding: 8px 10px; border-radius: 8px; border: 1px solid #437570; background: #06110f; color: #fff; font: inherit; }
  details { border: 1px solid #24433c; border-radius: 10px; margin: 0 0 8px; }
  summary { padding: 8px 12px; cursor: pointer; overflow-wrap: anywhere; }
  pre { margin: 0; padding: 8px 0; overflow-x: auto; font: 13px/1.5 ui-monospace, Menlo, Consolas, monospace; border-top: 1px solid #24433c; }
  pre span { display: block; min-width: max-content; padding: 0 12px; }
  .added { background: #12391f; } .removed { background: #451a1f; } .place { color: #9db5ad; }
  #status { min-height: 24px; color: #ffc266; }
</style>
<main>
  <nav><a href="/conversas">As minhas conversas</a><a href="/prs">Os meus PRs</a><a href="/">O que partilho</a></nav>
  <h1>${title}</h1>
  <p>${intro}</p>
  <p id="status" role="status"></p>
  ${body}
</main>
<script nonce="${nonce}">
  const $ = (id) => document.getElementById(id);
  for (const link of document.querySelectorAll("nav a")) if (link.pathname === location.pathname) link.setAttribute("aria-current", "page");
  const say = (text) => { if ($("status").textContent !== text) $("status").textContent = text; };
  const add = (parent, tag, text, look) => { const node = document.createElement(tag); if (text) node.textContent = text; if (look) node.className = look; parent.append(node); return node; };
  const call = async (route, body) => {
    const response = await fetch(route, { method: body ? "POST" : "GET", headers: { "X-Local-Page": "1", ...(body ? { "Content-Type": "application/json" } : {}) }, body: body && JSON.stringify(body) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.reason || "failed");
    return result;
  };
  const when = (time) => time ? new Date(time).toLocaleString("pt-PT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
${script}
</script>
</html>`;

const chatsPage = (nonce) =>
  page(nonce, {
    title: "As minhas conversas",
    intro: "As sessões do Claude Code abertas neste PC, ao vivo. Só tu as vês: esta página está no teu PC e nada daqui vai para o prédio. Para responder, usa a sessão onde ela está aberta.",
    body: `<div class="actions" id="sessions" role="group" aria-label="Sessões"></div><div id="messages"></div>`,
    script: `
  const STATUS = { waiting: "à espera de ti", working: "a trabalhar", idle: "parado" };
  let chosen = null, version = "", shown = "";
  const draw = (messages) => {
    const atEnd = innerHeight + scrollY >= document.body.scrollHeight - 80;
    $("messages").replaceChildren();
    for (const { role, content, timestamp } of messages) {
      const box = add($("messages"), "div", "", role === "user" ? "message mine" : "message");
      add(box, "small", (role === "user" ? "Tu" : "Claude") + (timestamp ? " · " + when(timestamp) : ""));
      add(box, "div", content, "text");
    }
    if (messages.length === 0) add($("messages"), "p", "Esta sessão ainda não tem mensagens.");
    if (atEnd || !shown) scrollTo(0, document.body.scrollHeight);
    shown = chosen;
  };
  const load = async () => {
    try {
      const { sessions } = await call("/conversas/lista");
      if (!sessions.some(({ id }) => id === chosen)) { chosen = sessions[0]?.id ?? null; version = ""; shown = ""; $("messages").replaceChildren(); }
      const buttons = sessions.map(({ id, name, status }) => {
        const button = document.createElement("button");
        button.type = "button"; button.dataset.id = id; button.setAttribute("aria-pressed", String(id === chosen));
        button.textContent = name + " · " + STATUS[status];
        button.onclick = () => { chosen = id; version = ""; shown = ""; void load(); };
        return button;
      });
      const look = (nodes) => [...nodes].map((node) => node.dataset.id + node.textContent + node.getAttribute("aria-pressed")).join();
      if (look($("sessions").children) !== look(buttons)) {
        const focused = document.activeElement?.dataset?.id;
        $("sessions").replaceChildren(...buttons);
        buttons.find((button) => button.dataset.id === focused)?.focus();
      }
      if (!chosen) return say("Não há sessões do Claude Code abertas. Quando abrires uma, aparece aqui.");
      const wanted = chosen;
      const chat = await call("/conversas/ler?id=" + encodeURIComponent(wanted) + "&version=" + encodeURIComponent(version));
      if (wanted !== chosen) return;
      version = chat.version;
      if (chat.messages) draw(chat.messages);
      say("");
    } catch { say("O programa não está a responder. Reinicia o PC ou instala outra vez a partir do prédio."); }
  };
  setInterval(() => { if (document.visibilityState === "visible") void load(); }, 2000); void load();`,
  });

const pullsPage = (nonce) =>
  page(nonce, {
    title: "Os meus PRs",
    intro: "Os teus pull requests do GitHub, com a tua conta. Só tu os vês: esta página está no teu PC e nada daqui vai para o prédio.",
    body: `<div class="actions"><button type="button" id="back" hidden>Voltar à lista</button><button type="button" id="again">Atualizar</button></div><div id="content"></div>`,
    script: `
  const REASONS = {
    missing: "Falta a ferramenta do GitHub neste PC. Instala-a a partir de cli.github.com, abre o terminal e escreve: gh auth login",
    login: "Falta entrar no GitHub neste PC. Abre o terminal e escreve: gh auth login",
    invalid: "Não consegui abrir este PR.",
    failed: "O GitHub não aceitou o pedido. Verifica a internet e se tens acesso a este projeto.",
  };
  const REVIEWS = { APPROVED: "aprovou", CHANGES_REQUESTED: "pediu mudanças", DISMISSED: "revisão retirada", COMMENTED: "comentou", PENDING: "por enviar" };
  let round = 0, again = null;
  const run = async (action, retry) => {
    const mine = ++round; again = retry; say("A carregar…");
    try { const result = await action(); if (mine === round) say(""); return mine === round ? result : null; }
    catch (error) { if (mine === round) say(REASONS[error.message] || REASONS.failed); return null; }
  };
  const showList = async () => {
    $("back").hidden = true; $("content").replaceChildren();
    const lists = await run(() => call("/prs/lista"), showList);
    if (!lists) return;
    for (const [title, pulls, mine] of [["À espera da tua revisão", lists.toReview, false], ["Os teus", lists.mine, true]]) {
      add($("content"), "h2", title);
      if (pulls.length === 0) add($("content"), "p", "Nenhum, por agora.");
      const list = add($("content"), "div", "", "list");
      for (const pull of pulls) {
        const button = add(list, "button", pull.title); button.type = "button";
        add(button, "small", pull.repo + " #" + pull.number + " · " + pull.author + (pull.isDraft ? " · rascunho" : "") + " · " + when(pull.updatedAt));
        button.onclick = () => showPull(pull.repo, pull.number, mine);
      }
    }
  };
  const drawDiff = (parent, diff) => {
    for (const part of diff.split(/^(?=diff --git )/m).filter(Boolean)) {
      const lines = part.trimEnd().split("\\n");
      const start = lines.findIndex((line) => line.startsWith("@@"));
      const box = add(parent, "details");
      add(box, "summary", lines[0].replace(/^diff --git a\\/.* b\\//, ""));
      const code = add(box, "pre"); code.tabIndex = 0;
      if (start < 0) add(code, "span", "Sem alterações de texto para mostrar.", "place");
      else for (const line of lines.slice(start)) add(code, "span", line || " ", line[0] === "+" ? "added" : line[0] === "-" ? "removed" : line[0] === "@" ? "place" : "");
    }
  };
  const showPull = async (repo, number, mine) => {
    $("back").hidden = false; $("content").replaceChildren(); scrollTo(0, 0);
    const reload = () => showPull(repo, number, mine);
    const pull = await run(() => call("/prs/ler?repo=" + encodeURIComponent(repo) + "&number=" + number), reload);
    if (!pull) return;
    const content = $("content");
    add(content, "h2", pull.title);
    add(content, "p", pull.repo + " #" + pull.number + " · " + pull.author + " · " + pull.from + " → " + pull.to);
    const { failed, pending, passed } = pull.checks;
    add(content, "p", pull.files + (pull.files === 1 ? " ficheiro, +" : " ficheiros, +") + pull.additions + " −" + pull.deletions + (failed + pending + passed ? " · Verificações: " + passed + " certas, " + failed + " falhadas, " + pending + " a correr" : ""));
    if (pull.url.startsWith("https://")) { const link = add(add(content, "p"), "a", "Abrir no GitHub"); link.href = pull.url; link.target = "_blank"; link.rel = "noreferrer"; }
    if (pull.body) add(content, "div", pull.body, "message text");
    for (const { author, state, body, at } of pull.talk) {
      const box = add(content, "div", "", "message");
      add(box, "small", author + " " + (REVIEWS[state] || "comentou") + " · " + when(at));
      if (body) add(box, "div", body, "text");
    }
    add(content, "h2", "Alterações");
    if (!pull.diff) add(content, "p", "Não consegui mostrar as alterações. Vê-as no GitHub.");
    drawDiff(content, pull.diff);
    if (pull.diffCut) add(content, "p", "As alterações são muitas e só aparece o início. Vê o resto no GitHub.");
    if (!pull.open) return;
    add(content, "h2", "A tua resposta");
    const area = add(content, "textarea"); area.rows = 4; area.maxLength = 10000; area.setAttribute("aria-label", "A tua resposta");
    const actions = add(content, "div", "", "actions");
    const choices = [["COMMENT", "Comentar", "Publicar este comentário no GitHub?"]];
    if (!mine) choices.push(["APPROVE", "Aprovar", "Aprovar este PR no GitHub?"], ["REQUEST_CHANGES", "Pedir mudanças", "Pedir mudanças neste PR no GitHub?"]);
    for (const [event, label, question] of choices) {
      const button = add(actions, "button", label); button.type = "button";
      button.onclick = async () => {
        if (event !== "APPROVE" && !area.value.trim()) { say("Escreve primeiro a tua resposta."); return area.focus(); }
        if (!confirm(question)) return;
        for (const other of actions.children) other.disabled = true;
        const sent = await run(() => call("/prs/responder", { repo, number, head: pull.head, event, body: area.value }), reload);
        if (sent) { await reload(); say("Publicado no GitHub."); }
        else for (const other of actions.children) other.disabled = false;
      };
    }
  };
  $("back").onclick = () => showList(); $("again").onclick = () => again(); void showList();`,
  });

module.exports = { chatsPage, pullsPage };
