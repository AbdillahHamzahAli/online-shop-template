# Toko Online

An online store built with React Router v8 on Cloudflare Workers, with a Neon (PostgreSQL) database through Hyperdrive.

## Getting started

1. Create a Neon project in the **Singapore** region.
2. Copy the **direct** connection string (turn connection pooling off) into
   `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` in `.env`.
3. Run:

```bash
bun install
bun run db:migrate
bun run dev
```

Open http://localhost:5173/api/health. It should return `{"database":"ok"}`.

If `.env` does not exist yet, copy it from `.env.example` and set `BETTER_AUTH_SECRET`.

Product images are stored in a local simulation of R2 by default. To use the real bucket in
development, set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in `.env`. The token needs
edit access to Workers R2 Storage and Workers Scripts.

Checkout needs a RajaOngkir key, and payments need DOKU keys. `.env.example` lists the variables.
DOKU cannot send notifications to `localhost`. The open order page asks DOKU for the status itself,
so sandbox payments still arrive within about 30 seconds. `bun run fake:doku` works without keys. Open http://localhost:5173/cdn-cgi/local/scheduled to expire unpaid orders right away;
in production this happens every 10 minutes.

## Commands

| Command | Purpose |
|---|---|
| `bun run dev` | Development server on the Workers runtime |
| `bun run typecheck` | Check TypeScript types |
| `bun run test` | Run Vitest |
| `bun run db:generate` | Create a migration after a schema change |
| `bun run db:migrate` | Apply migrations to the database |
| `bun run db:studio` | Browse the database |
| `bun run db:local [port]` | Throwaway in-memory database for development, already migrated |
| `bun run fake:rajaongkir [port]` | Stand-in for RajaOngkir, for development without a key |
| `bun run fake:doku [port]` | Stand-in for DOKU Checkout, with a page that can pay, fail, or lose a payment |
| `bun run admin:create` | Create the first admin account |
| `bun run auth:generate` | Update `app/db/auth-schema.ts` after auth plugins change |
| `bunx shadcn add <name>` | Add a UI component |

## Structure

- `app/db/`: database schema and connection
- `app/lib/auth/auth.server.ts`: login and role configuration
- `app/routes/`: pages and API; register them in `app/routes.ts`
- `workers/app.ts`: Worker entry point
- `cloudflare.config.ts`: database, image, queue, and secret bindings

## Before deploying

1. Create a Hyperdrive configuration **with caching disabled**, then replace
   `REPLACE_WITH_HYPERDRIVE_ID` in `cloudflare.config.ts` with its ID.
2. Create the R2 bucket `tokoonline` (or change its name in `cloudflare.config.ts`) and the queue `toko-online-jobs`.
3. Set the Worker secrets `BETTER_AUTH_SECRET` (a new value, not the one in `.env`) and
   `BETTER_AUTH_URL` (the store's address), and the production values of `DOKU_CLIENT_ID`,
   `DOKU_SECRET_KEY`, and `RAJAONGKIR_API_KEY`.
4. In the DOKU dashboard, set the notification URL to
   `https://<store>/api/doku/notifications`. The path must be exactly this.
5. Connect a custom domain. Answers from RajaOngkir are not cached on `*.workers.dev`, which uses up
   the daily quota much faster.
6. Run the production migrations with the matching `DATABASE_URL`.
7. Set `DOKU_BASE_URL=https://api.doku.com` in the environment of the deploy command, then run
   `bun run deploy`. Parcels are sent from the subdistrict in `RAJAONGKIR_ORIGIN_ID`; its default is
   in `cloudflare.config.ts`.
