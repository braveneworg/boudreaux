<!--
This Source Code Form is subject to the terms of the Mozilla Public
License, v. 2.0. If a copy of the MPL was not distributed with this
file, You can obtain one at https://mozilla.org/MPL/2.0/.
-->

# Official Setup Instructions

Branch: `feature/generate-artist-bios-and-update-artist-details` · Base: `main`

A practical guide to getting this branch running **locally** and understanding what
**CI** needs. For the deeper AWS/SAM/IAM deploy details (CloudFront, image variants,
the full Lambda architecture) see the companion doc
[`artist-bios-deployment-and-secrets.md`](./artist-bios-deployment-and-secrets.md);
this guide is the developer-focused, day-to-day version.

> **TL;DR — run it locally with zero AWS:**
>
> ```bash
> mise install
> pnpm install
> DATABASE_URL='mongodb://localhost:27018/boudreaux-dev?replicaSet=rs0' pnpm run db:indexes
> BIO_GENERATOR_FAKE=true pnpm run dev
> ```
>
> Then open `/admin/artists`, edit an artist, and use **AI Bio Generation**.

---

## 1. What changed on this branch

| Area             | What's new                                                                                                                  | Why it matters for setup                                                  |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `bio-generator/` | A standalone AWS SAM Lambda (separate pnpm workspace) that writes bios with Gemini from MusicBrainz/Wikidata/Wikimedia data | New AWS resources + a Gemini key in SSM; deployed by its own workflow     |
| Web app          | Invokes the Lambda via `@aws-sdk/client-lambda`, re-hosts images to S3, renders sanitized HTML                              | New env vars: `BIO_GENERATOR_LAMBDA_NAME`, `BIO_GENERATOR_FAKE`           |
| Editing          | Tiptap rich-text editors for the three bio fields                                                                           | New deps: `@tiptap/*`, `html-react-parser`                                |
| Tests            | A Vitest `forks` project for the `html-react-parser` spec                                                                   | `bio-html.spec.tsx` runs in a different pool; consumers mock `./bio-html` |
| CI/CD            | `deploy-bio-generator.yml` (new), `BIO_GENERATOR_FAKE` in E2E, `BIO_GENERATOR_LAMBDA_NAME` in deploy                        | New GitHub secrets/variables                                              |
| Security         | `.gitleaks.toml` (new) allowlists bio-generator test fixtures                                                               | The pre-commit secret scan reads it automatically                         |

**Good news:** the only external service that needs a real key is **Gemini**.
MusicBrainz, Wikidata, and Wikimedia need no key (just a descriptive `User-Agent`,
already baked in). And you can do all local development with **no AWS at all** using
fake mode.

---

## 2. Toolchain

| Tool                 | Version               | How                                                                                                                                                              |
| -------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js              | pinned in `mise.toml` | `mise install` (once); `mise` then activates it automatically on `cd`. **Always run this before `pnpm` and `git push`** — the pre-push hook asserts the version. |
| pnpm                 | pinned in `mise.toml` | Installed by the same `mise install` — no corepack, no global pnpm.                                                                                              |
| Docker               | any recent            | Only for E2E (isolated MongoDB on `localhost:27018`)                                                                                                             |
| AWS CLI v2 + SAM CLI | latest                | Only if you deploy the Lambda manually (CI does it for you)                                                                                                      |

---

## 3. Accounts & secrets you must create

### 3.1 Gemini API key — the only required third-party key

This is only needed to run **real** generation (the Lambda). For local dev you can
skip it entirely and use fake mode (§5).

1. Sign up / sign in: <https://aistudio.google.com>
2. Create a key: <https://aistudio.google.com/apikey> (copied once).
3. Store it in **AWS SSM Parameter Store** as a `SecureString` at the exact path the
   Lambda reads (`/fakefour/gemini/api-key`):
   ```bash
   aws ssm put-parameter \
     --name "/fakefour/gemini/api-key" \
     --type "SecureString" \
     --value "AIza_REPLACE_WITH_YOUR_GEMINI_KEY" \
     --region us-east-1 \
     --overwrite
   ```

> The key lives **only** in SSM — never in `.env`, never committed, never passed to
> the web app. The Lambda fetches and caches it per cold start.

### 3.2 CI/CD: GitHub Actions secrets & variables

Set these under **Repo → Settings → Secrets and variables → Actions**
(<https://github.com/braveneworg/boudreaux/settings/secrets/actions>):

| Name                        | Type         | Used by                    | Purpose                                                                           |
| --------------------------- | ------------ | -------------------------- | --------------------------------------------------------------------------------- |
| `AWS_DEPLOY_ROLE_ARN`       | secret       | `deploy-bio-generator.yml` | IAM role assumed via GitHub OIDC to run `sam deploy`                              |
| `ALERT_EMAIL`               | secret       | `deploy-bio-generator.yml` | SNS subscription for the Lambda error alarm (empty disables it)                   |
| `BIO_GENERATOR_LAMBDA_NAME` | **variable** | `deploy.yml`               | Injected into the app's prod env; falls back to `fakefour-bio-generator` if unset |

The existing app deploy already relies on a long list of secrets (`AWS_ACCESS_KEY_ID`,
`DATABASE_URL`, `S3_BUCKET`, `NEXT_PUBLIC_CDN_DOMAIN`, Stripe/email, etc.) — those
are unchanged by this branch.

---

## 4. Local environment variables

This branch adds **two** web-app env vars (now in `.env.example` — copy them into
your local `.env`):

| Variable                    | When you need it             | Notes                                                                                                        |
| --------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `BIO_GENERATOR_FAKE`        | Local dev / E2E              | `true` → skip AWS + Gemini entirely and use the deterministic fixture. **Use this for everyday local work.** |
| `BIO_GENERATOR_LAMBDA_NAME` | Only for real Lambda invokes | `fakefour-bio-generator`. **Required by `env-manifest.ts`** when env validation runs.                        |

> ⚠️ `BIO_GENERATOR_LAMBDA_NAME` is in the required list in
> `src/lib/config/env-manifest.ts`. If you don't want to set it locally, run with
> `SKIP_ENV_VALIDATION=true` (env validation is also skipped automatically in test/E2E).
> `BIO_GENERATOR_FAKE=true` alone does **not** bypass validation.

Real generation also reuses the existing AWS/CDN vars (already in `.env.example`):
`AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`,
`AWS_S3_BUCKET_NAME` (or `S3_BUCKET`), and `NEXT_PUBLIC_CDN_DOMAIN` (or `CDN_DOMAIN`).

Suggested local `.env` additions:

```bash
# AI bio generation
BIO_GENERATOR_FAKE="true"                       # local dev: no AWS/Gemini
BIO_GENERATOR_LAMBDA_NAME="fakefour-bio-generator"
```

---

## 5. Local setup steps

```bash
# 1. Toolchain
mise install                                     # Node + pnpm from mise.toml

# 2. Install
pnpm install

# 3. Create the indexes the schemas declare, on the Docker Mongo
DATABASE_URL='mongodb://localhost:27018/boudreaux-dev?replicaSet=rs0' pnpm run db:indexes

# 4. Run the app in fake mode (no AWS, no Gemini, no S3)
BIO_GENERATOR_FAKE=true pnpm run dev
```

**Exercise the feature:**

1. Go to `/admin/artists` → **edit** an artist (generation needs a persisted artist).
2. Under the **Biography** heading, use **AI Bio Generation** → _Generate bios_.
   In fake mode this returns a deterministic fixture (prose + `picsum.photos` images +
   a Wikipedia link). Review and **Save**.
3. Edit the **bio / short bio / alt bio** rich-text editors (bold, italic, font-size,
   link, insert image) and **Save**.
4. View public output: `/artists`, `/artists/<slug>`, and `/artists/<slug>/bio`.

> In fake mode images come from `picsum.photos` (allow-listed in `next.config.ts`),
> so nothing is written to S3 and no external API is called.

---

## 6. Running tests locally

**App gate** (matches the pre-push hook expectations):

```bash
pnpm run typecheck && pnpm run test:run && pnpm run lint && pnpm run format
```

**Lambda suite** (separate workspace):

```bash
cd bio-generator && pnpm run test:run && cd ..
```

**E2E** (isolated Docker MongoDB; the Playwright web server sets `BIO_GENERATOR_FAKE`):

```bash
pnpm run e2e:docker:up
pnpm exec playwright test e2e/tests/artists e2e/tests/admin-artist-bio-generation.spec.ts
pnpm run e2e:docker:down
```

**Test-pool note (Vitest):** the bio HTML renderer's spec
(`src/components/bio-html.spec.tsx`) imports `html-react-parser`, which only loads
correctly under Vitest's **`forks`** pool — `vitest.config.ts` routes it to a dedicated
`jsdom-forks` project (`HTML_PARSER_SPECS`) while everything else stays on the faster
`vmThreads` pool. **If you write a new component that renders `<BioHtml>`, mock it in
that component's spec** (`vi.mock('./bio-html', …)`) so the spec stays on `vmThreads`;
otherwise it crashes at import with an opaque `domhandler` ESM error. See the two
existing examples: `artist-bio-content.spec.tsx`, `artist-detail-content.spec.tsx`.

**Shell-script specs:** the specs that drive a shell script through `spawnSync`
(`SHELL_SCRIPT_SPECS` in `vitest.config.ts`: the nginx config gate, the toolchain
asserts) block a worker for several seconds each, so a plain `pnpm run test:run` skips
them. CI runs them under the `shell-scripts` project automatically (`CI` is set); run
them locally with `pnpm run test:shell`. Add any new spec of that kind to the list —
`vitest.config.spec.ts` checks every entry exists and spawns a child process.

---

## 7. Git hooks — what blocks a commit / push

These run automatically via Husky:

**pre-commit**

- Blocks committing directly to `main`/`master`.
- `gitleaks protect --staged` — secret scan. It now reads `.gitleaks.toml`, which
  allowlists `bio-generator/src/*.spec.ts` (those tests use a literal `"test-key"`
  placeholder, not a real secret).
- `lint-staged` — `tsc-files` + `oxlint --fix` + `prettier` on staged files.
- `vitest --changed` — tests touching your changes.

**pre-push**

- Blocks pushing to `main`/`master`; requires the branch be up to date with
  `origin/main`; rejects `WIP`/`fixup!`/`squash!` commits.
- Asserts the Node and pnpm on `PATH` match `mise.toml`
  (`scripts/assert-toolchain.sh`) before running the gate.
- `pnpm exec tsc --noEmit`, `pnpm run lint`, `pnpm run test:coverage:check`.

> 🟡 **Most common gotcha:** `git push` fails the toolchain check because the
> hook inherits whatever Node is on your `PATH` and mise is not activated in
> that shell. Run **`mise install`**, and if you have ever run `corepack enable`
> against a mise-managed Node, run **`corepack disable`** — its pnpm shim
> shadows mise's pnpm. Do **not** use `--no-verify`.

---

## 8. CI overview

Five workflows are relevant:

**`.github/workflows/ci.yml`** — every check on every PR; after the merge, the build.

- On a pull request it runs lint and type check, the unit shards, coverage, the database
  contract specs, the Lambda checks, the nginx config check, the re-encoder image build, both
  Next.js builds and the E2E shards. The `main-branch` ruleset requires each of them by name
  and requires the branch to be up to date with `main`, so the run that lets a PR merge has
  tested the tree that lands.
- On the push to `main` that the merge makes it repeats none of them. It builds the app (the
  `nextjs-build` artifact `deploy.yml` ships) and updates the README's coverage and version
  badges. The coverage badge shows the committed baseline in `COVERAGE_METRICS.md`, not a
  fresh measurement.
- Renaming, adding or removing a job changes the ruleset's required checks and
  `scripts/ci/ci-required-checks.spec.ts` with it. A required check that no job reports blocks
  every PR.
- The E2E job sets `BIO_GENERATOR_FAKE: "true"` and `NEXT_PUBLIC_E2E_MODE: "true"`,
  and runs against the isolated Mongo at `mongodb://localhost:27018/boudreaux-e2e`
  (`SKIP_ENV_VALIDATION: "true"`). So CI exercises the admin bio flow **without** AWS
  or Gemini.

**`.github/workflows/deploy.yml`** — app image build/deploy. It starts when `ci.yml`'s run on
`main` completes, and deploys only when a push to this repository started that run and it
concluded `success`.

- Injects `BIO_GENERATOR_LAMBDA_NAME=${{ vars.BIO_GENERATOR_LAMBDA_NAME || 'fakefour-bio-generator' }}`
  into the production environment. Set the repo **variable** if your function name differs.
- **Creates the declared indexes when the schemas changed** (ADR-0012). The `schema-push` job
  runs `pnpm run db:indexes` against production before the container roll, and only when
  `packages/data-models` differs from the last deployed commit. See
  [Database schema changes](#database-schema-changes) below.
- **Refuses to deploy while a collection has its old name** (ADR-0036). Every run checks this
  first, and so does `deploy-stripe-webhook.yml`, which starts at the merge. Rename the
  collections, then re-run the failed deploy.

### Database schema changes

The deploy creates indexes itself; there is no manual step after a merge. MongoDB is
schemaless, so a new optional field needs nothing in production, but an index only exists once
the script has run.

How the `schema-push` job in `deploy.yml` decides
(`scripts/ci/schema-push-gate.sh`):

- Each release commit (`chore(release): v…`) carries a `Deployed-Sha: <sha>` trailer naming
  the commit that deploy shipped. The gate reads the newest one on `origin/main` and compares
  `packages/data-models/src` there, specs left out, against the commit being deployed.
  Different → push; same → skip.
- No release commit has a marker yet (before the first release that writes one) → skip.
- The marker names a commit the runner can't find → push (an extra push is harmless).
- The push runs after the images build and before the roll. If it fails, the deploy stops and
  the old containers keep serving.

The script only ever adds an index. One in production that the schemas no longer declare, or
declare another way, would have to be dropped: then it creates nothing, names each such index,
and fails the deploy. Drop those indexes by hand in the database's own console, after checking
that the live version does not need them, and re-run the deploy.

The runner connects from a GitHub-hosted IP, so the production database's network access list
must admit GitHub Actions runners.

**`.github/workflows/roll-host.yml`** — the host roll, shared by `deploy.yml` and `rollback.yml`.

- A `workflow_call` that writes the remote env file from the repository secrets, uploads the
  compose files, observability configs and `scripts/ci/deploy-remote.sh` from the commit it is
  given (`files_ref`), rolls the containers to two image digests, and verifies health. Both
  callers pass `secrets: inherit`, so the env list cannot drift between a deploy and a rollback.
- Every built image is tagged `sha-<commit>` at build time, and `deploy.yml`'s version-bump
  retags the deployed digests `vX.Y.Z` once the release exists. `latest` is the live image.
- A forward roll that fails after the old containers stop (compose cannot start the new ones,
  website or nginx is not running, or the health check fails) is rolled back on the host to the
  digests it found there, and the run still goes red with an `::error::` annotation naming the
  failure and whether the previous version is serving. No release, version tag or changelog
  entry is made for it. GHCR's `latest` still points at the failed build until the next deploy
  or rollback; a rollback with an empty `version` resolves to the newest tagged version, which
  is the one serving. If the annotation says manual intervention is required, the rolled-back
  version did not come up healthy either.

**`.github/workflows/maintenance.yml`** — close the site and pause the Stripe webhook, or open
both again, around a database change.

Actions → Maintenance → Run workflow, with `state` `on` or `off`. One run does both:

- **The site.** It sets or removes `~/boudreaux/maintenance/on` on the host over SSH. While the
  file exists, nginx answers every page with the maintenance page (`nginx/maintenance.html`) and
  status 503 (`nginx/maintenance.conf`), checked per request, so nothing is reloaded. `/api/health`, `/health`, Let's
  Encrypt's challenge and `/grafana/` still pass, so a deploy during the window can check the
  app. A deploy keeps the flag: it lives on the host, outside the containers.
- **The webhook.** It writes `true` or `false` to SSM `/fakefour/stripe/webhook-paused`. While it
  holds `true`, the Lambda answers every delivery 503 before it reads or writes anything, and
  Stripe delivers each event again later, for up to three days. The Lambda reads the parameter
  at most once a minute, so the run waits a minute before it ends.

**Smoke tests during the window.** Give your public IP address (v4 or v6) as `allow_ip` with
`on`: nginx lets that one address past the page (it writes `~/boudreaux/maintenance/allow-<ip>`),
so you test the real site at its own address. The address shows in the run's log. Run `on`
again with another address to change it; `off` forgets it.

The webhook is paused first. If the host cannot be reached, the run fails with the webhook
paused and the site open, and Stripe delivers anything bought meanwhile later.

The run fails if the home page does not answer 503 (`on`) or 200 (`off`), or the health check
does not answer 200. The OIDC deploy role (`AWS_DEPLOY_ROLE_ARN`) needs `ssm:PutParameter` on
`arn:aws:ssm:us-east-1:<account>:parameter/fakefour/stripe/webhook-paused`.
`scripts/ci/nginx-maintenance-test.sh` proves nginx's side in CI.

**`.github/workflows/rollback.yml`** — manual rollback to an earlier version (ADR-0021).

Actions → Rollback → Run workflow. Two inputs, both optional:

- `version` — the tag to deploy (`v4.438.0`). Empty means the version just below the live one.
  Only versions deployed after the image tagging began are targets; a deploy whose version bump
  was skipped (`version:skip`) has no tag and is not one.
- `force` — roll even though the schema tripwire blocked (see below).

What it does, in about two minutes: resolves the target and its digests from GHCR, finds the
target's deployed commit (the `Deployed-Sha` trailer on its release commit), diffs the
schema package between the live and target commits, then rolls the host through `roll-host.yml` with the
target's files and digests, verifies health, and moves `latest` in GHCR to the rolled digests so
a second rollback steps back one more version. It runs no build, test, lint or type check, never
pushes the schema, and writes no release commit or tag. The run summary records the operator,
the live version before, the target, and its deployed commit.

What it refuses:

- **Schema tripwire.** If the live version removed or retyped a field, or dropped an index, or renamed a collection, that
  the target still declares, the run fails with the diff in its summary. The rollback changes
  nothing in the database, so the older code would run without something it may need. Read the diff;
  if the older code does not depend on it, re-run with `force: true`. If it does, fix forward or
  create the index by hand before rolling. A target from before ADR-0036 is always blocked: it
  reads the collections by their old names, so the renames are reversed first.
- **A failed start or health check after the roll.** When compose cannot start the containers,
  website or nginx is not running, or the health check fails, the remote script leaves the
  containers as they are and the run goes red (`ROLLBACK_RUN=true` turns off its re-pull of the
  digests it found on the host, which would be the version you just tried to remove). Pick
  another version or fix forward.

What no rollback fixes: a version that already wrote documents the older code cannot read. That
is a data migration, not a deploy. The rule in `packages/data-models/AGENTS.md` (every version readable by its
predecessor; removals ship one version after the code stops writing the old shape) is what keeps
a one-step rollback safe.

Starting a rollback cancels a forward deploy in flight (same concurrency group); its images are
already in GHCR and the next merge rebuilds anyway.

**`.github/workflows/deploy-bio-generator.yml`** — deploys the Lambda (new).

- Triggers on push to `main` touching `bio-generator/**` (or manual `workflow_dispatch`).
- Uses GitHub **OIDC** (`AWS_DEPLOY_ROLE_ARN`) — no static AWS keys — region `us-east-1`,
  Node 24, pnpm.
- Steps: install → `pnpm run test:run` → `sam build` → `sam deploy` to stack
  `fakefour-bio-generator` (SAM artifact bucket `fakefour-sam-artifacts-us-east-1`,
  `AlarmEmail` from the `ALERT_EMAIL` secret) → prints the deployed function name.

**Required CI secrets/variables:** `AWS_DEPLOY_ROLE_ARN` (secret), `ALERT_EMAIL`
(secret), `BIO_GENERATOR_LAMBDA_NAME` (variable). See §3.2.

---

## 9. Deploying the Lambda

**Via CI (recommended):** merge a change under `bio-generator/**` to `main`, or run
`deploy-bio-generator.yml` from the Actions tab (_Run workflow_).

**Manually:**

```bash
cd bio-generator
pnpm install --frozen-lockfile
pnpm run test:run
npm install -g esbuild        # SAM's esbuild bundler
sam build
sam deploy \
  --s3-bucket fakefour-sam-artifacts-us-east-1 --s3-prefix fakefour-bio-generator \
  --stack-name fakefour-bio-generator --region us-east-1 \
  --capabilities CAPABILITY_NAMED_IAM \
  --no-confirm-changeset --no-fail-on-empty-changeset \
  --parameter-overrides Environment=production "AlarmEmail=you@example.com"
cd ..
```

Then read the deployed name and set it as the app's `BIO_GENERATOR_LAMBDA_NAME`
(repo variable for CI, runtime env for the server):

```bash
aws cloudformation describe-stacks \
  --stack-name fakefour-bio-generator --region us-east-1 \
  --query 'Stacks[0].Outputs[?OutputKey==`FunctionName`].OutputValue' --output text
```

---

## 10. Troubleshooting

| Symptom                                                                  | Cause                                          | Fix                                                                                                    |
| ------------------------------------------------------------------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| App: `Bio generator is not configured (BIO_GENERATOR_LAMBDA_NAME unset)` | Real invoke without the env var                | Set `BIO_GENERATOR_LAMBDA_NAME=fakefour-bio-generator`, or use `BIO_GENERATOR_FAKE=true` for local dev |
| Startup: env validation fails on `BIO_GENERATOR_LAMBDA_NAME`             | It's a required var                            | Add it to `.env`, or run with `SKIP_ENV_VALIDATION=true`                                               |
| Lambda: `SSM parameter /fakefour/gemini/api-key returned no value`       | Gemini key not stored / wrong region           | Re-run the `aws ssm put-parameter` in `us-east-1` (§3.1)                                               |
| `git push` fails on `tsc` with a Node version error                      | Hook ran under the wrong Node                  | `mise install` (Node 24) before `git push` — never `--no-verify`                                       |
| gitleaks blocks a commit on a `bio-generator` test                       | False positive on a placeholder key            | Already handled by `.gitleaks.toml`; add new fixture paths there if needed                             |
| Spec crashes at import with a `domhandler` ESM error                     | A new `<BioHtml>` consumer spec on `vmThreads` | `vi.mock('./bio-html', …)` in that spec (see §6)                                                       |
| E2E unexpectedly hits real AWS/Gemini                                    | Fake mode not set                              | Ensure `BIO_GENERATOR_FAKE=true` (the Playwright web server sets it; CI sets it in `ci.yml`)           |
| Bio image 403s on the CDN                                                | Requested width has no `_w{width}` variant     | Confirm `images.imageSizes`/`deviceSizes` in `next.config.ts` match `IMAGE_VARIANT_DEVICE_SIZES`       |
