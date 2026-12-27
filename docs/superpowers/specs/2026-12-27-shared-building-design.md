# Prédio partilhado: desenho

## Intenção

Várias pessoas que usam agentes de IA juntam-se num prédio 3D online. Cada pessoa tem um andar, e vê-se quem está a trabalhar. O convidado não instala o Claw3D: visita com o browser e, se quiser mostrar os seus agentes, corre um programa pequeno no PC.

## Objetivos

- Entrar no prédio com um link de convite e um nome, sem criar conta.
- Ver o andar de cada pessoa e um átrio com os agentes de todos.
- Mostrar os agentes de cada um como "a trabalhar" ou "parado", com atraso até cerca de 10 segundos.
- Funcionar com o PC do dono desligado.
- Caber nos planos gratuitos com cerca de 10 pessoas.

## Fora do âmbito

- Conversas, comandos ou envio de mensagens entre pessoas ou para agentes.
- Outras ferramentas além do Claude Code. O formato enviado é genérico, para as poder acrescentar depois.
- Ligar vários PCs da mesma pessoa. Uma ligação nova substitui a anterior.
- Vários prédios no mesmo site.
- Alterar o escritório local, que continua a ser onde se vêem conversas e se fala com agentes.

## O que faria isto falhar

- Sair do PC de alguém uma conversa, um caminho de ficheiro ou um nome de projeto que a pessoa não escolheu mostrar.
- O site público expor rotas da aplicação local, que leem ficheiros e definições do computador.
- Alguém sem convite ver o prédio.

## Restrições

- A Vercel não corre o servidor próprio do projeto (`server/index.js`), e ficheiros locais não persistem lá.
- O repositório é público: não leva segredos, nomes ou endereços pessoais. A licença MIT e a atribuição ao projeto original mantêm-se.
- O código do OpenClaw não é alterado.
- O plano gratuito da Vercel inclui 1 000 000 de chamadas a funções e 4 horas de CPU por mês. O do Upstash inclui 500 000 comandos por mês (consultado em 2026-12-27).

## Abordagens

1. **Aplicação separada no mesmo repositório (escolhida).** `apps/building` é uma aplicação Next.js própria que reutiliza o componente 3D. As rotas perigosas não existem nela. Custo: configurar a compilação para usar código da raiz.
2. **A mesma aplicação com um modo online.** Menos configuração, mas a segurança passa a depender de uma lista de rotas bloqueadas; uma rota nova esquecida ficava pública.
3. **Ponto de encontro no PC do dono.** Sem dados online, mas exige que o convidado instale o projeto e que o PC do dono esteja ligado. Rejeitada na conversa.

Para a atualização usa-se consulta periódica em vez de WebSockets: é mais simples, e 10 segundos de atraso chegam.

## Partes

### 1. Site (`apps/building`)

Páginas:

| Página | O que faz |
|---|---|
| `/` | O prédio. Sem sessão, explica que é preciso um convite. |
| `/convite#<código>` | Pede o nome e um botão "Entrar". O código vai depois do `#`, por isso não aparece nos registos do servidor. |
| `/dono` | Entrada do dono com a chave de dono. |

```
┌ PRÉDIO ───────────────────┐
│ Átrio   12 agentes        │
│ Rita    2 · 1 a trabalhar │      (escritório 3D do
│ Miguel  desligado         │       andar escolhido)
│ Tu      5 · parados       │
│ [Ligar os meus agentes]   │
│ [Convidar]  só o dono     │
└───────────────────────────┘
```

- O 3D é o `RetroOffice3D` em `readOnly`, com `OfficeAgent` construídos a partir dos dados recebidos. Objetos cujo clique abre ecrãs que precisam das rotas locais ficam sem ação no prédio.
- Um andar "desligado" não mostra bonecos.
- A página consulta o estado a cada 10 segundos, só com o separador visível. Se falhar, mantém o último estado e avisa que está sem ligação.
- Os textos da interface ficam em português.

### 2. Acesso

- **Dono:** existe uma chave aleatória na variável de ambiente `BUILDING_OWNER_KEY`. A primeira entrada com ela cria o membro dono.
- **Convite:** 128 bits aleatórios, uma utilização, 24 horas. É gasto só ao carregar em "Entrar", para que a pré-visualização do link numa app de mensagens não o consuma.
- **Sessão:** cookie `HttpOnly`, `Secure`, `SameSite=Lax`, válido 90 dias. Os pedidos que alteram dados verificam também a origem.
- **Perdeu o acesso:** o dono cria um link de regresso para esse membro, com as mesmas regras do convite.
- **Sair ou ser removido:** apaga o membro, as sessões, a ligação do programa e o último estado. Tem efeito no pedido seguinte.
- Códigos e chaves são guardados apenas como SHA-256.
- Limites: 12 membros, 20 agentes por membro, nomes até 40 caracteres.

### 3. API

| Rota | Quem | Função |
|---|---|---|
| `GET /api/building` | membro | andares e agentes |
| `POST /api/owner` | chave de dono | criar sessão de dono |
| `POST /api/invites` | dono | criar convite ou link de regresso |
| `POST /api/join` | convite | criar membro e sessão |
| `DELETE /api/members/[id]` | dono, ou o próprio | remover ou sair (o dono não se remove) |
| `POST /api/connect` | membro | código de ligação, uma utilização, 15 minutos |
| `POST /api/connect/claim` | código de ligação | trocar por uma chave do programa |
| `POST /api/report` | chave do programa | enviar o estado |

O envio tem só isto, e o servidor recusa campos a mais:

```json
{ "agents": [{ "id": "a1b2c3d4", "name": "Site", "status": "working" }] }
```

`status` é `working` ou `idle`. O `id` é aleatório e criado no PC; não deriva da sessão nem da pasta.

### 4. Dados

Upstash Redis, instalado pela Marketplace da Vercel e ligado só à produção.

- Um hash `building` com os campos `member:<id>`, `session:<hash>`, `device:<id>` e `report:<id>`. Uma leitura do prédio é um único comando.
- Convites e códigos de ligação em chaves próprias com expiração, consumidos com `GETDEL` para garantir uma só utilização.
- Um estado com mais de 150 segundos conta como "desligado".
- Em desenvolvimento, sem Redis configurado, usa-se memória. Em produção, a falta de configuração dá erro.

Estimativa para 10 pessoas, 22 dias por mês, com o programa ligado 8 horas e o prédio aberto 2 horas por dia: cerca de 265 000 chamadas e 370 000 comandos, mais os envios por mudança de estado. Cabe, com pouca folga no Redis; o intervalo de consulta é uma constante fácil de aumentar.

### 5. Programa de ligação

Um único ficheiro Node.js, sem dependências, servido pelo site em `/connect.js` e gerado a partir deste repositório. Precisa de Node.js 20 ou superior, e a página diz isso. A página mostra o comando para macOS/Linux e para Windows: descarregar o ficheiro e corrê-lo com o código de ligação.

- Usa `server/claude-sessions.js` para encontrar sessões abertas, com uma opção nova que nem abre os ficheiros das conversas.
- Na primeira vez lista os projetos e, para cada um, pergunta se o mostra e com que nome. Mostra exatamente o que vai enviar e pede confirmação.
- Um projeto novo fica escondido até a pessoa o escolher; o programa avisa no terminal.
- Várias sessões do mesmo projeto aparecem como agentes separados, numerados.
- Envia quando algo muda, no máximo a cada 5 segundos, e um sinal de vida a cada 60 segundos.
- Guarda a chave e as escolhas em `~/.claw3d-building/config.json`, legível só pelo utilizador. Voltar a correr não exige código novo.
- `Ctrl+C` envia uma lista vazia e termina. Sem rede, tenta de novo com intervalos crescentes. Se a chave foi revogada, termina com uma explicação.

O dono usa o mesmo programa para o seu próprio andar.

## Testes

- **Unitários:** convite de uma utilização (incluindo dois pedidos em simultâneo), expiração, permissões de cada rota, remoção, recusa de campos a mais, "desligado" após 150 segundos.
- **Privacidade:** com sessões falsas que contêm conversas e caminhos, nada disso aparece nos pedidos enviados pelo programa.
- **Compilação:** a aplicação publicada só contém as rotas da tabela acima.
- **No browser:** dono convida, segunda pessoa entra, liga o programa, o boneco muda de estado, o dono remove-a.
- Os testes existentes continuam a passar.

## Publicação

1. Construir e testar tudo localmente, com dados em memória.
2. Enviar o código para o repositório público do dono.
3. Com autorização: criar o projeto na Vercel (pasta raiz `apps/building`), instalar o Redis e definir a chave de dono.
4. Repetir o teste do browser no site publicado.

## Fica para quem constrói

- O pormenor da compilação de `apps/building` com código e dependências da raiz. É o primeiro passo e o maior risco técnico; se não resultar na Vercel, parar e rever a abordagem.
- Organização interna dos ficheiros, textos exatos e aspeto do painel, seguindo o estilo do menu de andares existente.
