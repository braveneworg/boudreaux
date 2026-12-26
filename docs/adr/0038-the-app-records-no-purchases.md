# ADR-0038: The app records no purchases

- **Status**: Accepted. The owner chose the shape for card 10 of the
  architecture review of 2026-12-23, and on 2026-12-25 chose to take
  `STRIPE_WEBHOOK_SECRET` out of the app's deploy at once.
- **Date**: 2026-12-25

## Context

In production a payment becomes a purchase in one place: the handler of the
Stripe webhook Lambda (`stripe-webhook/src/handler.ts`). It checks the
signature, the pause and the source address, and its two event handlers
store the purchase, make the guest buyer, send the confirmation email and
mark a refund.

The app had two more places, for local work only:

- `POST /api/stripe/webhook` (`src/app/api/stripe/webhook/route.ts`), which
  answered 404 in production. It was a second copy of the Lambda's rules, 406
  lines with 1162 lines of spec, and the copies had drifted. When a refunded
  buyer paid again, the Lambda gave them their purchase (#998). The route had
  no such rule: its create met the unique index on buyer and release, its
  two reads found no active purchase, and it answered 500. That is read from
  its code; it was not reproduced.
- A fallback in `GET /api/releases/[id]/purchase-status`, which outside
  production asked Stripe about a checkout no purchase was stored for, and
  stored one itself, with none of the Lambda's rules.

So a developer testing a purchase locally saw what the copies did, not what
production does. Nine repository and service methods, an email sender with
two templates, a config reader and a log channel existed for the copies
alone.

## Decision

**The app records no purchases. The Lambda's handler is the one place a
payment becomes a purchase, in production and on a developer's machine.**

- **The route and the fallback are deleted,** with what only they called.
  The purchase status poll only reads: until the handler has stored the
  purchase it answers `confirmed: false`, in every environment.
- **The Lambda package has a local runner** (`stripe-webhook/src/local-runner/`)
  that serves the Lambda's real handler over `node:http` on
  `127.0.0.1:4242`, at the path API Gateway routes, `/webhooks/stripe`. The
  signature check, the pause check, the source-address check and both event
  handlers are the ones production runs.
- **A seam in the handler.** `webhookHandler(config)` takes a `WebhookConfig`:
  how to read the pause, and how to load the secrets. `lambdaHandler` is the
  handler built with the SSM config. The local runner builds one with a config
  that reads the environment: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
  and `DATABASE_URL` for the secrets, `STRIPE_WEBHOOK_PAUSED=true` for the
  pause, and an allowlist of this machine's own addresses, since it listens
  on no other. An HTTP adapter hands a delivery over as API Gateway does.
- **Two scripts.** `pnpm run stripe:webhook` starts the local runner with
  the root's `tsx`; `pnpm run stripe` forwards Stripe's events to it. It
  is no part of the deployed bundle: `handler.ts` imports nothing from it,
  and `stripe-webhook/src/bundle.spec.ts` holds that.
- **The local runner writes to a database, so it has ask rules**
  (`.claude/settings.json`), and the ask-rule check lists its entry by name.
  The root script loads `.env` and `.env.local`, so a run with no
  `DATABASE_URL` on the command writes to the database those files name.
- **`STRIPE_WEBHOOK_SECRET` leaves the app.** The route was its only reader.
  It is out of the runtime config manifest
  ([ADR-0024](0024-runtime-config-has-one-manifest.md)), out of the deploy's
  required check and env file (`.github/workflows/roll-host.yml`) and out of
  `docker-compose.prod.yml`. The Lambda reads its own copy from SSM, as
  before. `SKIP_STRIPE_IP_CHECK` and `STRIPE_WEBHOOK_IP_RANGES` leave the
  manifest too; the Lambda's own reading of the first is unchanged.

## Considered options

- **The app loads the Lambda's handlers** and keeps a thin route in front of
  them. Rejected: the app's Docker build excludes the Lambda's folder
  (`.dockerignore`), and the handlers' modules import
  `@aws-sdk/client-ssm`, which the app does not depend on. The app would
  gain a dependency and a build path for a route production never serves.
- **Keep the route and port the buy-again rule to it.** Rejected: that is
  the drift mended once, with the next rule still to be copied by hand.
- **Keep forwarding `STRIPE_WEBHOOK_SECRET` for one more version,** so that a
  rollback across this change still boots. Offered, and not chosen.

## Consequences

- Locality: what happens to a payment changes in the Lambda package alone.
  Leverage: every local test of a purchase runs production's rules. The
  local runner is shallow by design, an adapter on each side of a handler it
  does not change.
- **After this version, Rollback to an earlier version fails at boot.** The
  older image's boot check requires `STRIPE_WEBHOOK_SECRET`, and the deploy
  no longer passes it: a rollback runs main's `roll-host.yml` with the older
  image ([ADR-0021](0021-a-rollback-is-code-only-and-targets-a-version-tag.md)).
  The owner chose this. To roll back across this version, fix forward or
  restore the name to `roll-host.yml` and `docker-compose.prod.yml` first.
- A local purchase is confirmed only while the local runner and `stripe listen`
  are both running. Without them the poll answers `confirmed: false` until
  it gives up, where the fallback used to store the purchase.
- Locally the confirmation email is the Lambda's: its own template, sent
  with `SendEmailCommand` where `EMAIL_FROM` is set, linking to `BASE_URL`
  where the app's linked to `NEXT_PUBLIC_BASE_URL`. The app's sender and its
  templates are deleted.
- Merging a change to the Lambda package redeploys the Lambda
  (`deploy-stripe-webhook.yml`). The change to `handler.ts` here is the
  seam; no check and no event handler changed.
- The handler reads `SKIP_STRIPE_IP_CHECK` from the process, as it did. A
  `true` left in a developer's `.env` files from the route skips the
  address check in the local runner too. It listens on `127.0.0.1` only and
  checks the signature either way.
- nginx had a location and a rate-limit zone for `/api/stripe/webhook`,
  which proxied to a 404 once the route was gone. A later clean-up removed
  both, and the general `/api/` location now answers the path.
- The GitHub Actions secret `STRIPE_WEBHOOK_SECRET` is read by no workflow.
  The Lambda's signing secret is the SSM parameter
  `/fakefour/stripe/webhook-secret`, which `scripts/setup-ssm-params.sh`
  writes.
