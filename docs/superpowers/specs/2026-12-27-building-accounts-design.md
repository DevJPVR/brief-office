# Prédio partilhado: contas e histórico

Substitui a parte "Acesso" do [desenho inicial](2026-12-27-shared-building-design.md). O resto mantém-se.

## Intenção

O prédio passa a ser de uma organização. Quem tem um email do domínio dela entra com a sua conta, e os seus agentes e o seu histórico ficam associados a esse email.

## Abordagens

1. **Entrar com Google (escolhida).** A organização usa o Google para o email. O Google prova de quem é o email; não há palavras-passe nem envio de emails.
2. **Código enviado por email.** Funciona com qualquer fornecedor, mas exige um serviço de envio e configurar o domínio.
3. **Email e palavra-passe.** Exige guardar palavras-passe, confirmar emails e recuperar contas.

## Contas

- Só entra quem tiver, no token do Google, `email_verified`, a organização (`hd`) igual ao domínio permitido e o email nesse domínio. O domínio e o email do administrador são configuração, não código.
- Fluxo com código de autorização, PKCE, `state` e `nonce`. O token vem diretamente do Google por HTTPS.
- A primeira entrada cria o andar, com o nome do perfil Google. A sessão dura 7 dias.
- A conta é identificada pelo email. Guarda-se também o identificador da conta Google: se o email for reatribuído a outra pessoa, os dados anteriores são apagados.
- Os convites, os links de regresso e a chave de dono deixam de existir.
- O administrador pode retirar o acesso, o que apaga os dados e impede novas entradas, e pode voltar a dá-lo.
- Cada pessoa pode terminar a sessão ou apagar a sua conta e todos os seus dados.
- Até 5 PCs por pessoa; ligar outro substitui o que está sem dar sinal há mais tempo. Até 60 pessoas.

## Histórico

- Só atividade: nome do agente, início e fim de cada período de trabalho. Nunca conversas.
- Cada pessoa vê apenas o seu. Não existe rota que mostre o de outra pessoa, nem ao administrador.
- Guardado por dia; cada dia expira sozinho 90 dias depois.
- Um período acaba quando o agente pára, desaparece ou deixa de dar sinal durante 150 segundos (nesse caso, conta até ao último sinal).
- A página de entrada e a de ligação explicam o que é guardado, durante quanto tempo e quem vê.

## Rotas

| Rota | Quem | Função |
|---|---|---|
| `GET /api/login`, `GET /api/login/callback` | todos | entrar com Google |
| `POST /api/logout` | membro | terminar a sessão |
| `GET /api/building` | membro | andares e agentes |
| `GET /api/history?days=7` | membro | o próprio histórico |
| `DELETE /api/members/[id]` | o próprio ou administrador | apagar a conta ou retirar o acesso |
| `POST /api/members/[id]/access` | administrador | voltar a dar acesso |
| `POST /api/connect`, `POST /api/connect/claim`, `POST /api/report` | como antes | ligar um PC e enviar o estado |

## Limite conhecido

Desativar uma conta no Google impede novas entradas, mas a sessão aberta dura até 7 dias e o programa de ligação continua a enviar. Para cortar logo, o administrador retira o acesso no prédio.
