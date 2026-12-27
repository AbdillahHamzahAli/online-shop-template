# Toko Online

Full-stack online store: React Router v8 (Framework Mode, SSR) on Cloudflare Workers, with a Neon PostgreSQL database through Hyperdrive. Initial setup and deploy steps are in `README.md`.

## Language

Write everything in the repository in English: identifiers, comments, log messages, tests, documentation, and commit messages. Text shown to shoppers and admins is in English too, and so are addresses and query parameters. Numbers and rupiah keep the Indonesian format (`Rp 150.000`).

## Stack

| Area | Technology |
|---|---|
| Package manager | Bun (`bun.lock`); do not use npm, pnpm, or yarn |
| Framework | React Router 8, React 19, Vite 8, TypeScript 5.9 strict |
| Runtime and deploy | Cloudflare Workers through the `cf` CLI, not `wrangler` |
| Database | PostgreSQL, Drizzle ORM 0.45, `pg` driver |
| Auth | Better Auth 1.7: email and password, `admin` plugin |
| UI | Tailwind CSS 4, shadcn/ui `base-nova` style on Base UI, Lucide icons |
| Tests | Vitest 5 |

Zod 4 validates forms. Charts use the shadcn `chart` component (Recharts). TanStack Table 9 (tables) is installed but not used yet. Use them before adding similar libraries.

## Commands

```bash
bun run dev            # development server on the Workers runtime, port 5173
bun run typecheck      # generate Cloudflare and route types, then run tsc
bun run test           # all tests
bun run test <path>    # a single test file
bun run build
bun run db:generate    # create a migration from schema changes
bun run db:migrate     # apply migrations
bun run db:local 54329 # throwaway in-memory database on this port, already migrated
bun run auth:generate  # update app/db/auth-schema.ts
bunx shadcn add <name> # add a UI component
```

After changing code, run `bun run typecheck` and `bun run test`. There is no linter or formatter yet.

## Request flow

`workers/app.ts` creates a database client and an auth instance for every request and puts them in a `RouterContextProvider`. Loaders and actions read them from the context:

```ts
import { authContext, dbContext } from "~/lib/server/context.server";

export async function loader({ request, context }: Route.LoaderArgs) {
  const db = context.get(dbContext);
  const session = await context.get(authContext).api.getSession({ headers: request.headers });
}
```

- Never store `db` or `auth` in module-level variables. Workers must not reuse connections across requests; Hyperdrive handles pooling.
- `PRODUCT_IMAGES` (R2) is available as `imagesContext`. When `CLOUDFLARE_API_TOKEN` is set, `bun run dev` reads and writes the real bucket. Leave it unset for tests and experiments, so they use the local simulation. To use another binding, such as `JOBS` (queue), add a new context in `app/lib/server/context.server.ts` and set it in `workers/app.ts`.
- `JOBS` is only a producer binding so far; there is no `queue` handler to process its messages.

## Routes

- Every route must be registered in `app/routes.ts`. New files in `app/routes/` are not picked up automatically.
- Import types from `./+types/<file-name>`. If the types do not exist yet, run `bun run typecheck`.
- Server-only code uses the `.server.ts` suffix so it stays out of the browser bundle.
- Use the `~/` alias for imports from `app/`.
- `app/lib/` has one folder per subject: `auth/`, `cart/`, `catalog/`, `checkout/`, `orders/`, `payments/`, `reports/`, `shipping/`, `vouchers/`, and `server/` for what every request needs (context, configuration, scheduled jobs). Only helpers for the whole app, such as `format.ts`, stay directly in it.
- Before using a React Router API, read `.agents/skills/react-router/SKILL.md` and the docs for the installed version in `node_modules/react-router/docs/`.

## Database

- `app/db/schema.ts` is the schema entry point for Drizzle and Better Auth. New tables must be exported from it.
- Store tables live in `app/db/shop-schema.ts`.
- `app/db/auth-schema.ts` is generated; do not edit it by hand. Change the plugins in `app/lib/auth/auth.server.ts`, then run `auth:generate`, `db:generate`, and `db:migrate` in that order.
- Never change a migration in `drizzle/` that has already been applied. Create a new one.
- `drizzle.config.ts` prefers `DATABASE_URL` over the local URL. When that variable is set, `db:migrate` and `db:studio` act on that database, which may be production.
- Hyperdrive caching must stay disabled so stock and prices are never stale.

### Store data rules

- Money is stored as whole rupiah, without decimals.
- Price and stock live in `product_variant`. A product without options still has one variant with `options` set to `{}`.
- Option display order comes from `product.option_names`, because `jsonb` does not preserve key order.
- Decrease stock with a single `UPDATE ... WHERE stock >= quantity` in the same transaction that creates the order. Restore stock exactly once when an order expires or is cancelled.
- Guests can check out without an account. `cart.user_id` and `order.user_id` are null for guests, and the guest cart ID is kept in a signed cookie. Merge the carts on login.
- Guests open their order through a link containing `order.id` (a random UUID). Never grant access based on `order_number` or email alone.
- Product discounts: `price` is the selling price and `compare_at_price` the strikethrough price. Discount codes: `voucher`, at most one per order.
- Recalculate prices, vouchers, and totals on the server at checkout. `total = subtotal - discount + shipping_cost`.
- Increase `voucher.used_count` in the same transaction that creates the order, and decrease it if the order expires or is cancelled. Per-customer limits are counted by `order.customer_email`, which must be lowercase.
- An order with a total of 0 does not create a `payment`; mark it as paid right away.
- `order` and `order_item` store copies of the address, product name, and price. Never read current prices for past orders.

## Payments (DOKU Checkout)

Payment code is in `app/lib/payments/`. Documentation: https://developers.doku.com/llms.txt

- `settlePayment` is the only place that marks a payment as paid. Call it only for a DOKU notification with a valid signature or through `settleIfPaid`, which asks DOKU's Check Status (the order page and `expireOrders` use it), never for the browser redirect. The amount must match.
- Never send DOKU the same `Request-Id` or invoice number twice. The real API refuses a repeat with 400 `REQUEST ID ALREADY USED`, although its documentation promises the original answer. When an answer is lost, close the payment and create a new one.
- Orders expire 10 minutes after `expires_at`, because Check Status is only dependable from 60 seconds after a payment.
- Money can arrive for an expired or cancelled order: the payment becomes `paid`, the order stays as it is, and a refund is due.
- Read and show WIB times with `app/lib/payments/wib.ts`.
- Verify the signature against the raw body, before parsing the JSON.
- Ignore `transaction.status` `FAILED`: in Checkout, buyers can still try another method.
- Notifications can arrive more than once. Save `Request-Id` to `payment_notification` with `onConflictDoNothing`, and make status changes safe to repeat.
- `invoice_number` is at most 30 characters, letters and digits only. Create a new one for every `payment` row.
- If `line_items` are sent, their sum must equal `order.amount`, including shipping and discounts.
- Before processing a refund, add its amount to `payment.refunded_amount` in the same transaction that creates the `refund` row; the database rejects amounts above the payment. Subtract it again if the refund fails.
- DOKU documents no refund API for Checkout, so admins send every refund by hand: `online` in the DOKU dashboard, `bank_transfer` from the store's bank account. `createRefund` reserves the amount, then `completeRefund` or `failRefund` closes it (`app/lib/payments/refunds.server.ts`).
- Drizzle puts query parameters in error messages. Catch and replace errors from queries that contain a bank account number, as `createRefund` does.
- Only admins may create refunds, and bank account numbers must never be logged.
- `expired_date` from DOKU is in WIB, UTC+7 (`yyyyMMddHHmmss`), while `Request-Timestamp` is in UTC.

## Orders and shipping

- Change `order.status` only through `moveOrder` (`app/lib/orders/move-order.server.ts`). It locks the order, refuses impossible moves, and gives stock and voucher use back once, when an order becomes `cancelled` or `expired`. A paid order that never shipped is cancelled first and refunded after that.
- Lock the order first, before its payments and notifications, then its variants by ascending ID, then the voucher.
- Vouchers that an order used cannot be deleted, only deactivated.
- Call RajaOngkir only through `callRajaOngkir` (`app/lib/shipping/rajaongkir.server.ts`). The calls per day are limited and shared by checkout and tracking.
- Track parcels only through `trackParcel`, which caches every answer. Load it in the browser with `useTracking`, not a fetcher: a failing fetcher replaces the page with an error.
- `bun run fake:rajaongkir` and `bun run fake:doku` stand in for the real services. Their scripts say what to set in `.env`.

## Auth

- Better Auth handles `/api/auth/*`. In the browser, use `authClient` from `~/lib/auth/auth-client`.
- Check the session and `role` in loaders and actions. Hiding UI elements is not access control.

## Admin

- `requireAdmin` in `routes/admin/layout.tsx` guards every page and action below `/admin`. Add new admin pages as children of that route in `app/routes.ts`; only `/admin/login` is outside it. Keep the layout's `loader`: without it, client navigations could skip the guard. Read the signed-in admin from `adminContext`.
- Routes stay thin: parse the form, call one function, return the result. Rules and queries live in `app/lib/catalog/*.server.ts` as plain functions that take `db` first.
- Validate forms with `parseForm(schema, formData)` and return an `ActionResult` (`app/lib/form.ts`). Expected failures are returned, not thrown.
- Do not check for duplicates before writing. Catch the error and use `isUniqueViolation(error, constraintName)`.
- Call `lockProduct(tx, productId)` first in every transaction that depends on or changes a product's status, option names, set of variants, or image order. It keeps an active variant on every active product.
- Child routes of a product read it with `useProduct()` from `~/lib/catalog/use-product`.
- Orders: queries are in `app/lib/orders/admin-orders.server.ts` and changes in `manage-orders.server.ts`. `possibleActions(status)` in `actions.ts` decides which buttons show. Admin times are in WIB; use `formatDateTime` from `~/lib/orders/dates`.
- The dashboard reads its sales figures from `getSalesReport` (`app/lib/reports/sales-report.server.ts`), with periods in WIB.
- Show a toast with `toast.add({ title, type: "success" })` from `~/components/ui/toast`, in the store as well.

## Store

- The store opens with the product list: `/` redirects to `/products`.
- Shopper pages are children of `routes/store/layout.tsx`. Its `ErrorBoundary` shows errors; throw `data(null, { status: 404 })` for a missing page. Build addresses of the product list (`/products?category=...&sort=...`) with `storeSearch()` from `~/lib/catalog/store-search`.
- Read the catalog through `app/lib/catalog/storefront.server.ts`. It only returns active products and active variants, so drafts never reach shoppers.
- The chosen variant is in the URL as `?variant=<sku>`.
- The design is pure black and white, set by `.store` in `app/app.css`; only product photos, errors, and the icon that removes a cart line bring color. Put `dark` on a black section to invert its tokens. Headings use `font-stretch-expanded`.
- Change a cart only through `app/lib/cart/cart.server.ts`; every change calls `lockCart` first, and so does `placeOrder`. Read its ID with `readCartId`.
- The store layout loads again only after a form that is not GET, which keeps the cart count right.
- Wrap `clientLoader` and `clientAction` in `keepPageWhenOffline`, so a lost connection does not replace a half-filled form with the error page.
- `placeOrder` (`app/lib/checkout/place-order.server.ts`) is the only place that creates orders. It calls RajaOngkir before the transaction, never inside it. The same `orderId` always gives the same order.
- Use `searchDestinations` and `findRates` (`app/lib/shipping/rates.server.ts`), which cache answers. Service names can contain `:`, `<`, and `>`.
- `checkVoucher` only looks; `applyVoucher` locks and counts a use.

## UI

- The shadcn components here use Base UI, not Radix. Do not copy examples that use `asChild` or `@radix-ui/*`.
- For a link that looks like a button, use `<Link className={cn(buttonVariants({ variant }))}>`. Without `cn`, conflicting classes are not merged.
- Use the color tokens from `app/app.css` (`bg-primary`, `text-muted-foreground`), not raw colors such as `bg-blue-500`.
- Tailwind 4 is configured in `app/app.css`; there is no `tailwind.config`.

## Logging

- Log on the server only through `app/lib/server/log.server.ts`, never with `console`: `logEvent` for what happened as it should, `logWarning` for what nobody has to act on, and `logError` for failures. Cloudflare Issues reports every `logError`.
- Every change to an order, payment, refund, account, or the catalog logs one event. Add one when you add such a change.
- Inside a transaction, use `transact(db, ...)` instead of `db.transaction`, and log with `onCommit(tx, () => logEvent(...))` (`app/lib/server/transaction.server.ts`), so nothing is logged that was rolled back.
- Keep the message the same every time and put what differs in the fields: `logError("DOKU refused a request", { path, status }, error)`. Use the same field names everywhere: `orderNumber`, `invoiceNumber`, `paymentId`, `refundId`, `requestId`, `productId`, `variantId`, `sku`, `voucherCode`, `r2Key`.
- `traceRequest` (`app/lib/server/trace-request.server.ts`) wraps every request in `workers/app.ts`. Everything a request logs has the same `traceId`, a `step` (`request`, `validation`, `query`, `event`, `response`, `warning`, or `error`), and an `actor`. Scheduled jobs use `withTrace`. Images and `/__manifest` are only logged when they fail.
- `requireAdmin` sets the `actor` to the admin. Before that, a visitor of `/admin` or `/api` is `unknown`.
- `parseForm` logs whether a form is valid. Wrap what an action returns after that in `logRefusal`, so the log shows why a valid form was still refused. Messages of a form must never repeat what was typed.
- `createDb` logs every query that changes data, and other queries when they fail or take 500 ms or more, always without the values. Never put a value in the text of a query, such as with `sql.raw`.
- An error page shows `ErrorCode`: the first 8 characters of the `traceId` of the failed request.
- Never log personal data (email, name, phone, address, bank account number) or an `order.id`: whoever knows that ID can open the order. Log `orderNumber` instead.
- React Router's errors go through `handleError` in `app/entry.server.tsx`, and Better Auth's through its `logger` option. Errors in the browser arrive through `reportBrowserError` at `/api/browser-errors`.
- Workers Logs keeps everything for at most 7 days. What must last longer belongs in the database.

## Tests

Put tests in `app/test/`, in the same place as the code in `app/`: `app/lib/format.ts` is tested by `app/test/lib/format.test.ts`. Import the code through `~/`. The files directly in `app/test/` are shared helpers. Vitest runs on Node, not the Workers runtime, so Cloudflare bindings are unavailable and must be mocked.

For code that uses the database, `createTestDb()` from `~/test/db.server` returns an empty, migrated, in-memory PostgreSQL (PGlite) typed as `Db`. It is one connection, as is `db:local`: inside `db.transaction`, use only `tx`, because a query on `db` would wait forever.

## Cloudflare

- Bindings and secrets are declared in `cloudflare.config.ts`; this project does not use `wrangler.toml` or `wrangler.jsonc`. The `Env` type is derived from that file.
- Find commands with `bunx cf cli search "<task>"` and documentation with `bunx cf docs search "<question>"`. Never include names, domains, IDs, or tokens in the queries.
- Do not run `bun run deploy` or production migrations unless asked.

## Do not edit or commit

- `.env` contains secrets. Add new variables to `.env.example` without real values.
- `.react-router/` and `.cloudflare/` are generated. `.cloudflare/output` holds the build output.
