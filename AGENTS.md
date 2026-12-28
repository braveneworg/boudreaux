# boudreaux — Agent & Contributor Guidelines

Last updated: 2026-12-25

Single source of truth for how to work in this repository — for humans and for
every AI coding agent. Tool-specific files (e.g. `CLAUDE.md`) defer to this
document. Directory-specific rules live in nested `AGENTS.md` files and
hard-won lessons in `docs/lessons/` — load both on demand as described below;
never preload everything.

## How to work

- Every edit happens in a worktree branched off freshly-fetched `origin/main`
  (`.claude/worktrees/<type>-<name>`, branch renamed to `<type>/<name>`) —
  never in the main checkout.
- Every worktree gets copies of all of the main checkout's `.env*` files so it
  can build, run, and pass its git hooks. `.worktreeinclude` copies them into
  worktrees made by `claude --worktree` or subagent isolation; for any other
  worktree (e.g. `git worktree add`), copy them yourself —
  `cp -p <main-checkout>/.env <main-checkout>/.env.local <worktree>/`. Copying
  is required; reading them stays forbidden (hard constraint 2), and the live
  values they carry make hard constraint 1 mandatory.
- TDD is non-negotiable: write the test first, watch it fail, then implement.
  Every feature and bug fix ships with tests.
- Quality over speed. These guidelines are binding — when code can't comply,
  say so rather than silently working around them.
- Reuse before you create — search for an existing component, type, field, or
  util before adding one. Server Components, Server Actions for mutations, and
  named exports are the default posture.
- Gate before committing — all four must pass:
  `pnpm run typecheck && pnpm run test:run && pnpm run lint && pnpm run format`.

## Hard constraints

1. **Database isolation** — the copied `.env*` files point at live databases.
   Try out new functionality that could change data (dev-server mutations,
   seed or maintenance scripts, `db:indexes`, migrations) only against a
   dockerized MongoDB — `pnpm run e2e:docker:up` serves one on
   `localhost:27018` — never the production, testing, or staging database.
   Point the process at it with a command-scoped variable, e.g.
   `DATABASE_URL='mongodb://localhost:27018/boudreaux-dev?replicaSet=rs0' pnpm run dev`
   (seed it the same way), never `export` it — values already in the
   environment win over `.env*` — and check that URL before anything writes.
   Seed, `db:indexes`, restore, backfill/migration scripts,
   and `next dev`/`next start` run outside Docker prompt for approval
   (`.claude/settings.json` ask rules), so keep the `DATABASE_URL` prefix on
   the command where the approver sees it. Approve such a prompt only when
   the command itself shows `DATABASE_URL=` pointing at `localhost:27018`;
   without that prefix it uses the live database URL from the copied `.env`,
   so deny it. When you add a script or `package.json` script that writes to
   the database, add matching ask rules —
   `scripts/check-database-ask-rules.spec.ts` fails the gate until you do.
   One exception, made by the owner: `pnpm run board:bot` and
   `pnpm run board:bot:clear` write to the live database when they are given
   `--live`. An agent runs them so only when the owner has asked for that very
   run. Without `--live` they name the database on `localhost:27018`
   themselves, so approve that form without a prefix
   ([ADR-0042](docs/adr/0042-the-board-bot-runs-the-site-unchanged-on-one-machine.md)).
   Before touching E2E, the DB, builds, dev servers, seed scripts, or anything
   that reads the environment, read [`e2e/AGENTS.md`](e2e/AGENTS.md) in full.
   When in doubt, stop and ask.
2. **Secrets and `.env*`** — never read, print, decrypt, or pipe the contents
   of `.env*`, `.envrc`, `*.pem`, `*.key`, `id_*`, `.aws/credentials`,
   `.npmrc`, `~/.config/gh/hosts.yml`, or any secret-bearing file — with any
   tool, even piped through `head`/`wc` or redirected; running the command
   captures the value regardless. Copying `.env*` files into a worktree is
   required and is not reading. `.claude/settings.json` deny rules block
   reading `.env` and every `.env.*` (`.env.example` included). Never quote
   or log any value from them,
   even partially; never run `git diff`/`show`/`log -p`/`grep` on paths that
   may contain secrets without confirming the path is safe. Treat every other
   `.env*` as production secrets (gitignored / "dev only" does not make them
   safe); refuse pasted `.env` content. Redact to `***` any env var matching
   `*_URL`, `*SECRET*`, `*TOKEN*`, `*KEY*`, `*PASSWORD*`, `*PASSWD*`,
   `*CREDENTIAL*`, `*DSN*`, `*CONNECTION*` before it could appear in output.
   If a task "needs" a secret value, ask for a placeholder. If a secret (even
   partial) appears in any output or input: stop, tell the user it must be
   rotated, do not repeat it, and wait.

## Directory guides (load on demand)

Before working under a directory, read its `AGENTS.md`:

| File                                                               | Covers                                                              |
| ------------------------------------------------------------------ | ------------------------------------------------------------------- |
| [`src/AGENTS.md`](src/AGENTS.md)                                   | Architecture, TypeScript rules, data fetching, unit testing, naming |
| [`src/app/AGENTS.md`](src/app/AGENTS.md)                           | Components, forms, styling, accessibility, performance              |
| [`src/components/AGENTS.md`](src/components/AGENTS.md)             | Shared components: what lives here, the one import spelling         |
| [`src/lib/AGENTS.md`](src/lib/AGENTS.md)                           | Server Actions, repositories, services, validation, decorators      |
| [`e2e/AGENTS.md`](e2e/AGENTS.md)                                   | E2E DB isolation (mandatory), Playwright practices                  |
| [`packages/data-models/AGENTS.md`](packages/data-models/AGENTS.md) | Schemas, indexes, seed, MongoDB safety                              |

## Lessons (load on demand)

Hard-won, repo-specific lessons live in `docs/lessons/<category>/` — one file
per lesson. Never preload them all. Before starting work that matches a
category, read every file in that category's directory, recursing into any
subdirectories:

| Category          | Load before                                                 |
| ----------------- | ----------------------------------------------------------- |
| `git-workflow/`   | branching, committing, pushing, PRs, code review            |
| `e2e-playwright/` | writing, running, or debugging E2E specs; changing the seed |
| `react-nextjs/`   | UI components, dynamic imports, Radix, bundling             |
| `mongo/`          | schema, seed, or query changes                              |
| `naming/`         | naming a module, function, constant, flag, or file          |
| `nginx/`          | `nginx/nginx.conf`: rate-limit zones, locations, headers    |
| `ops/`            | production incidents, third-party free tiers, runbook work  |
| `performance/`    | Lighthouse / Core Web Vitals, document size, asset loading  |
| `testing/`        | writing or debugging unit tests, vitest mocks               |
| `tooling/`        | shell-heavy work, lint config, stress-repro runs            |
| `validation/`     | Zod schemas, validating external input                      |

When corrected — or when you catch your own mistake — add the lesson as a new
file in the matching category (create a new category directory if none fits)
before continuing, so it never happens again.

## Stack

Versions track `package.json` — update this block when they change.

- TypeScript 6 (strict), Node 24 + pnpm 12 (both from `mise.toml`, never
  global) — `pnpm exec` for CLI tools (`tsx`, …). CI enforces that
  every other declared version agrees with `mise.toml`
  (`scripts/check-toolchain-pins.sh`), so bump the pin there and nowhere
  else.
- Next.js 16 (App Router, Turbopack dev, webpack build), React 19.
- Mongoose 9 + MongoDB; AWS SDK S3 v3 (presigned URLs — 24h download, 15min
  upload); better-auth (magic-link + social OAuth, admin plugin); Stripe 21
  (payment-mode checkout, PWYW); AWS SES.
- shadcn/ui (Radix), Tailwind v4, lucide-react, Jost font; RHF 7 + Zod 4;
  TanStack Query 5; Vitest 5 + Playwright; oxlint 1 (`.oxlintrc.json`, with
  ESLint plugins oxlint lacks bridged through `jsPlugins`) + Prettier.

Shipped: digital formats + S3 presigned up/download + freemium quota; Stripe
PWYW checkout + download gate; tour management + admin CRUD; release search +
media player; playlists; videos.

## Commands

```bash
pnpm run dev                  # Dev server (Turbopack)
pnpm run build                # Production build (webpack)
pnpm run test:run             # Unit tests once (test = watch mode)
pnpm run test:shell           # Shell-script specs (CI runs them; local run skips them)
pnpm run test:db              # DB contract specs on Docker Mongo 27018 (CI runs them; local run skips them)
pnpm run test:coverage:check  # Coverage + regression check vs COVERAGE_METRICS.md
pnpm run test:e2e             # Playwright E2E
pnpm run e2e:docker:up        # Start isolated E2E Mongo (localhost:27018)
pnpm run e2e:docker:down      # Tear down E2E Mongo + volumes
pnpm run typecheck            # tsc on tracked types
pnpm run lint                 # oxlint check + auto-fix (--max-warnings 0)
pnpm run format               # Prettier write (format:check = no write)
pnpm run db:indexes           # Create the indexes the schemas declare
pnpm run board:bot            # Fill the board with bots' posts on Docker (board:bot:clear undoes it)
pnpm run seed                 # Seed dev DB (tsx scripts/seed/seed.ts)
pnpm run stripe               # Forward Stripe webhooks to localhost:3000
```

## Commits & git hooks

- Conventional Commits, enforced by commitlint: header ≤50 chars INCLUDING the
  `type(scope): ` prefix and gitmoji (counts as 2); body/footer lines ≤72.
  Format `type(scope): <gitmoji> subject` — `feat: ✨`, `fix: 🐛`,
  `refactor: ♻️`, `perf: ⚡`, `docs: 📝`, `test: ✅`, `chore: 🔧`, `style: 🎨`.
  The type drives the automated version bump + `CHANGELOG.md` — pick it
  accurately.
- Never commit or push to `main`; never bypass hooks with `--no-verify`; never
  add AI attribution / `Co-authored-by` lines. Atomic commits when working
  autonomously.
- Husky: **pre-commit** blocks `main`, runs gitleaks, lint-staged, and
  `vitest --changed`; **pre-push** requires up-to-date with `origin/main`,
  rejects WIP/`fixup!` commits, asserts Node/pnpm match `mise.toml`
  (`scripts/assert-toolchain.sh` — fast local feedback, but `--no-verify`
  skips it; CI is the unskippable check), runs `tsc --noEmit`, lint, and
  `test:coverage:check`; **post-merge** reinstalls deps when the
  lockfile changed.
- CI (`.github/workflows/ci.yml`): every check runs on the pull request, and
  the `main-branch` ruleset requires each one by name, with the branch up to
  date with `main`. After a merge the run on `main` repeats none of them: it
  builds the app the deploy ships and updates the README badges. A CI job
  renamed, added or removed changes the ruleset's required checks and
  `scripts/ci/ci-required-checks.spec.ts` with it (see
  `docs/lessons/git-workflow/a-ci-job-name-is-also-in-the-ruleset.md`).

## Conventions

- Secure defaults always (CORS, cookie flags, rate limits); least privilege;
  validate and sanitize all external input. Config and secrets in env vars —
  never hardcoded. Auth cookies are `httpOnly`/`secure`/`sameSite`; web
  storage only for non-sensitive client state.
- Dependencies: reuse an existing one before adding (check `package.json`);
  weigh bundle size, maintenance, security, and MPL-2.0 compatibility.
- Add the MPL header from `HEADER.txt` to every new source file. AI-generated
  markdown goes in `docs/auto-generated/`; never author docs from files
  outside this repo. Never commit generated files or build artifacts.
- When editing a line, confirm nearby comments are still accurate.
- Refactor with confidence — tests, types, and review catch mistakes. Update
  or remove tests to match the new structure; no orphaned tests or code.

## Agent skills

Per-repo config for the engineering skills (`to-tickets`, `triage`, `to-spec`,
`wayfinder`, …). Skills resolve these pointers at runtime.

### Issue tracker

GitHub Issues on `braveneworg/boudreaux`, driven via the `gh` CLI.
See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`,
`ready-for-human`, `wontfix`), applied as GitHub issue labels.
See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `CONTEXT.md` at the root is the glossary; decisions live in
`docs/adr/`. See `docs/agents/domain.md`.

### Architecture review

No card without a reachability proof: a review may claim a defect only
with a call-site path, a Docker-Mongo repro, or a failing test, verified
at `HEAD`; otherwise it is a shape card and says so.
See `docs/agents/architecture-review.md`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
