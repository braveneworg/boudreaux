# e2e/ — Playwright E2E

Before writing, running, or debugging specs, read every file in
`docs/lessons/e2e-playwright/` — they encode expensive CI-only failures.

## E2E database isolation (MANDATORY)

E2E tests, the seed script, and the Playwright web server **must** run only
against the local Docker MongoDB container — never a URL from `.env*`, the
shell, or any other source. Worktrees carry copies of the real `.env*` files
(root `AGENTS.md`), so a process that falls back to them reaches live data —
these rules are what keep E2E runs on the container.

- The only acceptable URL is
  `mongodb://localhost:27018/boudreaux-e2e?replicaSet=rs0` (container
  `boudreaux-e2e-mongo`). Never read `.env*` to "find" a DB URL — use this
  hardcoded value.
- Never set/export/pass `DATABASE_URL` from the host shell. Pass
  `E2E_DATABASE_URL` (or rely on the hardcoded default in
  `scripts/database/e2e-url.ts`) and let the harness scope it to the child
  process. That module throws for any other host, so `playwright.config.ts`,
  the seed and the specs all refuse to start on one.
- Launch any E2E Node process (web server, seed) with a clean, allowlisted env
  via either the Docker stack (`pnpm run e2e:docker:up`) or `env -i` with only
  `PATH`, `HOME`, `NODE_ENV=test`, `E2E_DATABASE_URL`,
  `DATABASE_URL=mongodb://localhost:27018/boudreaux-e2e?replicaSet=rs0`,
  `AUTH_SECRET=<test-only>`, `AUTH_URL=http://localhost:3000`.
  `playwright.config.ts` starts the web server with the `CLOUDFRONT_*`
  variables blanked to `''`, so videos play from `/e2e/video/e2e-video.mp4`
  as in CI instead of a signed URL on the live CDN.
- Before running, confirm the web server's effective `DATABASE_URL` points to
  `localhost:27018`; if not, refuse to run. There is no
  escape hatch, and none may be added.
- Unexpected results (empty seed, "release not found", 404s) → first
  hypothesis is wrong-database. Stop and surface to the user before retrying.

## Practices

- Cover critical user flows and error paths; use fixtures and page objects to
  cut duplication; keep tests deterministic and parallel-safe.
- Commands: `pnpm run e2e:docker:up` / `e2e:docker:down` for the isolated
  Mongo (localhost:27018); `pnpm run test:e2e` for the suite.
- A local run builds into `.next/e2e`, so it can go beside a dev server of the
  same checkout. Two runs at once in one checkout still collide.
- Import `test` and `expect` from `e2e/fixtures/base.fixture`, never from
  `@playwright/test`. The fixture routes `cdn.fakefourrecords.com` to a local
  image, so no spec waits on the live CDN. Any context a spec creates with
  `browser.newContext` must call `routeCdn(context)` (`e2e/helpers/cdn-mock.ts`)
  before it is used.
- A spec stores and checks its own rows through `database`
  (`e2e/helpers/e2e-database.ts`), never through a client of its own.
  `purge` removes rows with everything that points at them. The base fixture
  closes the connection.
- Keep the suite passing during refactors; add specs for new flows and edge
  cases uncovered along the way.
