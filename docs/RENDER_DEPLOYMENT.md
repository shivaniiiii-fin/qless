# Qless — Render Deployment Guide (Day 1 Foundation)

A safe blueprint template is provided at [`render.yaml`](../render.yaml). It contains **no secrets** and does not trigger any paid upgrade automatically. Review current Render plan pricing and quotas in the Render dashboard before provisioning resources.

## Services

| Service | Type | Build Command | Start / Publish Path | Health Check |
| --- | --- | --- | --- | --- |
| `qless-server` | Web Service (Node) | `npm ci && npm run build:server` | `node server/dist/index.js` | `/api/v1/health` |
| `qless-client` | Static Site | `npm ci && npm run build:client` | `client/dist` | `/` |

## Required Environment Variables (Enter Manually in Render)

### `qless-server`
- `NODE_ENV` — `production`
- `PORT` — `10000`
- `COOKIE_SECURE` — `true`
- `DATABASE_URL` — PostgreSQL connection string (secret; enter manually in Render)
- `JWT_SECRET` — Random secret, minimum 32 characters (secret; enter manually in Render)
- `CLIENT_ORIGIN` — Exact deployed frontend origin (e.g., `https://qless-client.onrender.com`, no trailing slash)

### `qless-client`
- `VITE_API_BASE_URL` — Exact deployed backend origin (e.g., `https://qless-server.onrender.com`, no trailing slash)

## Migration Procedure

After creating the PostgreSQL database and setting `DATABASE_URL`:

```bash
npm run migrate
```

Never drop or reset a production database to resolve a migration error.

## Day 1 Smoke-Test Checklist

1. `GET https://<backend>/api/v1/health` returns `200` with `database.connected: true`.
2. Opening `https://<frontend>` renders the Qless Day 1 shell showing API status `Healthy` and PostgreSQL `Connected`.
3. `GET https://<backend>/api/v1/clinics/<any-uuid>` without auth returns `401`.
4. Confirm no secrets appear in Render build or runtime logs.

## Current Deployment Status

**Not deployed yet on Day 1** — pending:
1. Verified GitHub remote & push.
2. PostgreSQL database creation and manual entry of `DATABASE_URL` and `JWT_SECRET` in Render.
3. User confirmation of Render service plan/pricing.
