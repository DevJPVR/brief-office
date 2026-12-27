# Prédio partilhado: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Site na Vercel onde convidados têm um andar e mostram os seus agentes do Claude Code.

**Architecture:** `apps/building` é uma aplicação Next.js própria, workspace npm do repositório, que importa o 3D de `src/`. A lógica está num serviço sem HTTP sobre um `Store` (memória ou Redis). Um programa Node de ficheiro único envia os estados.

**Tech Stack:** Next.js 16.1.7, React 19, `@upstash/redis`, esbuild (gerar o programa), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-27-shared-building-design.md`

## Global Constraints

- Node.js 20 ou superior no programa; sem dependências em execução.
- Interface em português. Nada pessoal ou secreto no repositório.
- Limites: 12 membros, 20 agentes por membro, nomes até 40 caracteres, convite 24 h, código de ligação 15 min, sessão 90 dias, "desligado" após 150 s, consulta a cada 10 s, sinal de vida a cada 60 s, envio no máximo a cada 5 s.
- Códigos e chaves guardados só como SHA-256.
- Nenhuma rota além das da tabela do desenho.

## Review Focus

- Duplo clique em "Entrar": só um membro criado; a segunda resposta explica que o convite já foi usado. (Tarefa 2)
- Nome vazio, só espaços ou com caracteres de controlo: recusado. (Tarefa 2)
- PC suspenso e retomado: o programa volta a enviar sem código novo. (Tarefa 5)
- Dois projetos com o mesmo nome de pasta: escolhas independentes. (Tarefa 5)
- Programa corrido dentro de um projeto ESM: por isso é servido como `/connect.cjs`, e não `.js`. (Tarefa 5)

---

### Task 1: Compilar uma aplicação separada com o 3D

**Files:** Create `apps/building/{package.json,next.config.ts,tsconfig.json,postcss.config.mjs,app/layout.tsx,app/globals.css,app/page.tsx,components/OfficeScene.tsx}`; Modify `package.json` (workspaces, scripts `building`, `building:build`), `Dockerfile` se `npm ci` precisar do workspace.

**Interfaces:** Produces `OfficeScene({ agents, floorId, title }: { agents: FloorAgent[]; floorId: string; title: string })`.

- [ ] Criar a aplicação com `@/*` a apontar para `../../src/*` e `turbopack.root` na raiz.
- [ ] `npm run building:build` termina sem erros; `next start` mostra o 3D com dois agentes fictícios no browser.
- [ ] A lista de rotas da compilação não tem rotas de `src/app/api`.
- [ ] Se falhar por limitação da Vercel ou do Next: parar e rever a abordagem.

### Task 2: Serviço e armazenamento

**Files:** Create `apps/building/lib/{store.ts,service.ts}`; Test `tests/unit/buildingService.test.ts`.

**Interfaces:** Produces
- `Store { hgetall(key); hget(key, field); hset(key, fields); hdel(key, fields); put(key, value, ttlSeconds); take(key) }`, `createMemoryStore(now)`, `createRedisStore(redis)`.
- `createBuilding({ store, ownerKey, now }): { ownerLogin(key, name), createInvite(session, memberId?), join(code, name?), view(session), removeMember(session, id), createConnectCode(session), claimConnectCode(code), report(token, body) }`
- `BuildingError(status, message)`; `BuildingView { me: { id, role }, floors: { id, name, isOwner, online, agents: FloorAgent[] }[] }`; `FloorAgent { id, name, status: "working" | "idle" }`.

- [ ] Testes: convite serve uma vez com dois `join` em simultâneo; convite expira às 24 h; link de regresso devolve o mesmo membro; só o dono convida e remove outros; o dono não se remove; remoção invalida sessão, chave e estado; `report` recusa campos a mais, estados desconhecidos, 21 agentes, ids repetidos; "desligado" aos 151 s; 13.º membro recusado sem gastar o convite; nome vazio recusado; nenhum código em claro no armazenamento.
- [ ] Ver falhar, implementar, ver passar, commit.

### Task 3: Rotas HTTP

**Files:** Create `apps/building/lib/{http.ts,building.ts}` e os `route.ts` da tabela do desenho; Test `tests/unit/buildingRoutes.test.ts`.

**Interfaces:** Consumes Task 2. Produces a API da tabela.

- [ ] Testes: `GET /api/building` sem cookie dá 401; cookie `HttpOnly; Secure; SameSite=Lax`; pedido com cookie e origem diferente ou em falta dá 403; corpo acima de 16 KB dá 413; em produção sem Redis dá 500 e não usa memória; o conjunto de `route.ts` é exatamente o da tabela.
- [ ] Ver falhar, implementar, ver passar, commit.

### Task 4: Interface

**Files:** Create `apps/building/components/{BuildingScreen.tsx,JoinForm.tsx,OwnerForm.tsx}`, `apps/building/app/{convite,dono}/page.tsx`; Modify `apps/building/app/page.tsx`.

**Interfaces:** Consumes API da Task 3 e `OfficeScene`.

- [ ] Átrio com agentes de todos os andares ligados; andar "desligado" sem bonecos; consulta a cada 10 s só com o separador visível; aviso quando sem ligação.
- [ ] Convidar, link de regresso, remover, sair e "Ligar os meus agentes" com comandos para macOS/Linux e Windows.
- [ ] O código do convite é lido do `#` e só é enviado ao carregar em "Entrar".
- [ ] Verificar no browser que cliques nos objetos 3D não abrem ecrãs que chamem rotas inexistentes.

### Task 5: Programa de ligação

**Files:** Create `apps/building/connector/{core.js,main.js}`, `apps/building/scripts/build-connector.mjs`; Modify `server/claude-sessions.js` (opção `readMessages`, por omissão `true`); Test `tests/unit/buildingConnector.test.ts`.

**Interfaces:** Consumes `POST /api/connect/claim`, `POST /api/report`. Produces `createReportBuilder(): (sessions, choices) => { agents }`, `runConnector({ site, code, configDir, claudeConfigDir, ask, fetch, log })`, ficheiro `public/connect.cjs`.

- [ ] Testes: com `readMessages: false` nenhum ficheiro de conversa é aberto; o corpo enviado não contém pasta, id de sessão nem texto de conversas; projeto novo não é enviado; pastas homónimas têm escolhas separadas; sessões do mesmo projeto numeradas; falha de rede volta a tentar; 401 termina; configuração com permissões `0600`; o ficheiro gerado corre numa pasta com `"type": "module"`.
- [ ] Ver falhar, implementar, ver passar, commit.

### Task 6: Verificação completa

- [ ] Suite inteira, ESLint e tipos dos ficheiros tocados.
- [ ] No browser, com dois perfis: convite, entrada, programa ligado a sessões reais do PC, mudança de estado, remoção.
- [ ] `apps/building/README.md` com desenvolvimento e publicação.
- [ ] Pedir autorização antes de criar o projeto na Vercel e o Redis.
