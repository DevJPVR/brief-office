# Shared building

A small website where invited people get a floor in a shared 3D building and can show which of their Claude Code sessions are working. It is a separate app from Claw3D, so none of the local app's API routes are published with it. The design is in [`docs/superpowers/specs/2026-12-27-shared-building-design.md`](../../docs/superpowers/specs/2026-12-27-shared-building-design.md).

## Run it locally

From the repository root:

```bash
npm install
echo "BUILDING_OWNER_KEY=$(openssl rand -hex 32)" > apps/building/.env.local
npm run building
```

Open `http://localhost:3100/dono` and sign in with that key. Without a Redis database, data is kept in memory and lost on restart. In Safari the session cookie needs HTTPS, so use another browser for local development.

## Publish on Vercel

1. Import the repository and set the root directory to `apps/building`.
2. Install Upstash Redis from the Vercel Marketplace and connect it to the production environment only.
3. Set `BUILDING_OWNER_KEY` in production to a random value of at least 32 characters.
4. Deploy, open `/dono`, and sign in.

| Variable | Purpose |
|---|---|
| `BUILDING_OWNER_KEY` | The owner's sign-in key. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Database. `KV_REST_API_URL` and `KV_REST_API_TOKEN` also work. |

## What is shared

The connector (`connector/`, served as `/connect.cjs`) sends the name its user typed for each project and whether the session is working or idle. It does not open conversation files, and it does not send folders or session ids. New projects stay hidden until the user names them. Its settings and key are stored in `~/.claw3d-building/config.json`.
