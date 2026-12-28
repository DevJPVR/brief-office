# Shared building

A website where the people of one organization sign in with their Google Workspace account, get a floor in a shared 3D building, and can show which of their Claude Code sessions are working. It is a separate app from Claw3D, so none of the local app's API routes are published with it. The design is in [`docs/superpowers/specs`](../../docs/superpowers/specs): the [building](../../docs/superpowers/specs/2026-12-27-shared-building-design.md) and its [accounts](../../docs/superpowers/specs/2026-12-27-building-accounts-design.md).

## Run it locally

Create `apps/building/.env.local`. These values use a test login that accepts any name and email, and that production ignores:

```bash
ALLOWED_EMAIL_DOMAIN=example.com
ADMIN_EMAIL=ana@example.com
GOOGLE_CLIENT_ID=local
GOOGLE_CLIENT_SECRET=local
BUILDING_FAKE_GOOGLE_URL=http://localhost:3199
```

Then, from the repository root, run `npm install` and, in two terminals:

```bash
npm run building:login
npm run building
```

Open `http://localhost:3100`. Without a Redis database, data is kept in memory and lost on restart. In Safari the session cookie needs HTTPS, so use another browser for local development.

## Publish on Vercel

1. Import the repository and set the root directory to `apps/building`.
2. Install Upstash Redis from the Vercel Marketplace and connect it to the production environment only.
3. In Google Cloud, in a project of your organization, set the OAuth consent screen audience to **Internal** and create an OAuth client of type **Web application**. Its authorized redirect URI is `https://<your address>/api/login/callback`.
4. Set the variables below for production and deploy.

| Variable | Purpose |
|---|---|
| `BUILDING_URL` | The public address, such as `https://building.example.com`. Defaults to the project's production address on Vercel. |
| `ALLOWED_EMAIL_DOMAIN` | Only Google Workspace accounts of this domain can enter. |
| `ADMIN_EMAIL` | The person who can take away and restore access. |
| `NEXT_PUBLIC_BRAND_NAME` | Optional. The name on the building and its pages. Read when building the site. |
| `NEXT_PUBLIC_BRAND_SYMBOL` | Optional. A one-colour SVG symbol as view box and path: `0 0 24 24\|M0 0h24v24z`, without the backslash. Read when building the site. |
| `CLICKUP_TOKEN` | Optional. A ClickUp personal token (`pk_…`), used only to read. Turns on the task boards. |
| `CLICKUP_TEAM_ID` | Optional. The workspace, when the token opens more than one. |
| `CLICKUP_SHARED` | Optional. With `true`, people also see the tasks on each other's boards. The token's account decides what can be seen, so use one that has no access to private folders. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | The OAuth client from step 3. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Database. `KV_REST_API_URL` and `KV_REST_API_TOKEN` also work. |

## What is shared

The connector (`connector/`, served as `/connect.cjs`) sends the name of each project and whether each session is working or idle. It does not open conversation files and does not send paths or session ids. If the user allows it on the settings page, it also sends how much each session did today, in numbers only: tokens, requests, files changed, commands and minutes. The agents mention them in their conversations on the rooftop (`lib/talk.ts`), which are written in advance and use no AI model. When an agent stops to wait for its user, the connector says so and the building tells only that user. The building keeps when each agent worked for 90 days and shows that history only to its own user.

People can also tell each other things, always by their own hand (`lib/team.ts`): how they are now (fades after 12 hours), a request for help (7 days), their part of the week (8 weeks) and tips (until deleted). The weekly summary suggests project names from the person's own history, and shares only what they write. Everything goes when the account is deleted. The whiteboard, the meeting table and the bookshelf on each floor open these too. "Fazer a reunião" seats everyone who shared their part around the table, on the screen of whoever opens it.

People furnish their own floor with the same editor as the local office. What they save is checked in `lib/layout.ts`, because everyone else draws it.

Conversations and pull requests are only on pages of the installed program (`connector/private-pages.js`), never in the building. It reads conversations while someone has that page open, and uses the GitHub account of the `gh` tool on that computer. Any program or user of that same computer can reach a local page, so shared computers are not a good place for it.

Notices are shown by the browser while a tab with the building is open. Nothing is sent to a push service.

People can rename or remove their own agents in the building ("Gerir os meus agentes"). The choice is kept there, by the project name the connector sends (`lib/choices.ts`), so it applies at once and to every computer of that person.

There are two ways to run it:

- **Installer** (`lib/installer.ts`): made in the browser with a one-time code inside. It downloads the official Node.js, checks its hash, puts everything in `~/.claw3d-building` and starts with the computer (a LaunchAgent on macOS, a `Run` registry entry on Windows). It has no window. People choose what to show at `http://127.0.0.1:47821`, which only answers to that computer. Nothing is shared before they do. With "show new projects" on, a new project appears under its folder name.
- **Terminal**: asks for each project's name and runs while the window is open.

The installers are not signed, so macOS and Windows show a warning the first time. Installed copies do not update themselves; installing again replaces them. To use a newer Node.js, change the version and hashes in `lib/installer.ts`.