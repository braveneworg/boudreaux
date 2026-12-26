# The app has no Stripe webhook route

This replaces two statements of
[Stripe webhooks never reach the container in production](stripe-webhooks-never-reach-the-container.md):
that the Next.js route `src/app/api/stripe/webhook/route.ts` "exists for
local `stripe listen` testing only", and the rule that "the container route
is a development stand-in". The rest of that lesson stands.

Since [ADR-0038](../../adr/0038-the-app-records-no-purchases.md)
(2026-12-25) the app records no purchases. The route is deleted, and so is
the fallback in the purchase status poll that stored a purchase outside
production. The Stripe webhook Lambda's handler
(`stripe-webhook/src/handler.ts`) is the one place a payment becomes a
purchase. Locally the Lambda's local runner (`stripe-webhook/src/local-runner/`,
`pnpm run stripe:webhook`) serves that same handler on `127.0.0.1:4242`,
and `pnpm run stripe` forwards Stripe's events to it.

The route had been a second copy of the Lambda's rules, and the copies had
drifted: the buy-again rule of #998 was in the Lambda alone. A stand-in
that is a copy tells a developer what the copy does.

Rules:

- For anything Stripe-webhook shaped, read `stripe-webhook/` and nothing
  else. There is no second implementation to compare it with.
- `nginx/nginx.conf` still has a location and a rate-limit zone for
  `/api/stripe/webhook` until a later clean-up. It proxies to a 404. It is
  no evidence of a route.
- The app does not read `STRIPE_WEBHOOK_SECRET`, `STRIPE_WEBHOOK_IP_RANGES`
  or `SKIP_STRIPE_IP_CHECK`. The Lambda reads its secrets from SSM and its
  local runner reads them from the environment. A claim about one of these names
  starts in `stripe-webhook/`.
- The local runner writes to the database `DATABASE_URL` names, and the root
  script loads `.env` and `.env.local`. Put `DATABASE_URL` for the Docker
  MongoDB on the command, as for any other script that writes
  (root `AGENTS.md`, hard constraint 1).
- To give local work production's behaviour, serve production's module
  through an adapter. Do not write a local copy of it.
