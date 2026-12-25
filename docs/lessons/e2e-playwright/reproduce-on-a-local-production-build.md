# Reproduce a CI-only failure on a local production build

CI runs the E2E suite against the production build (`CI=true`,
`node .next/standalone/server.js`); a local run uses `next dev`. A failure
seen only in CI needs the production build before it is called a flake.

The `nextjs-build-e2e` artifact of a CI run cannot be reused on macOS: its
standalone `node_modules` carries Linux binaries (sharp,
`sharp`). Build locally the way the `build-e2e` job does:

```bash
env -i PATH="<mise node bin>:<mise pnpm dir>:/usr/bin:/bin:/usr/sbin:/sbin" HOME="$HOME" \
  DATABASE_URL='mongodb://localhost:27018/build-placeholder?replicaSet=rs0' \
  SKIP_ENV_VALIDATION=true SKIP_CDN_ASSET_PREFIX=true NODE_ENV=production \
  NEXT_PUBLIC_E2E_MODE=true <the job's other NEXT_PUBLIC_* placeholders> \
  AUTH_SECRET=<test-only placeholder> AUTH_URL=http://localhost:3000 \
  pnpm exec next build --webpack
mkdir -p .next/standalone/.next/static .next/standalone/public
cp -R .next/static/. .next/standalone/.next/static/
cp -R public/. .next/standalone/public/
CI=true E2E_DATABASE_URL='mongodb://localhost:27018/boudreaux-e2e?replicaSet=rs0' \
  pnpm exec playwright test <specs> --workers=2 --retries=0
```

- The build's placeholder `DATABASE_URL` must point at `localhost:27018`,
  even though the build never connects. The CI job uses `localhost:27017`;
  copying it on 2026-10-04 got the command denied by the database ask rules
  (root `AGENTS.md`, hard constraint 1), which is the rule working.
- `env -i` drops the shell's PATH, so `pnpm` and `node` must be named by
  their mise install directories (`which pnpm node` beforehand).
- macOS `cp` has no `-T`; `cp -R src/. dest/` merges the same way.
- Build in a worktree without `.env*` files, or the build reads them. Every
  worktree has them (root `AGENTS.md`) and they are never deleted, so in
  practice: put each `NEXT_PUBLIC_*` value the app builds an address from on
  the build command, pointing at the E2E server
  (`NEXT_PUBLIC_BASE_URL=http://127.0.0.1:3000
NEXT_PUBLIC_HOST_NAME=http://127.0.0.1:3000`). Next.js inlines
  `NEXT_PUBLIC_*` at build time, in server code too, so the value the web
  server is started with arrives too late. On 2026-11-12 a build without
  them took the production host from the copied `.env`: the attachment
  spec's upload to the local sink was addressed to the live site, the page's
  `connect-src` refused it, and the spec failed with "The upload did not
  finish" on the production build only. The trace's `*.network` log showed
  the host. CI's build has no env files, so CI never sees this.
- A session isolated in a worktree refuses a command that sets `HOME`
  ("injecting git configuration"). Leave `HOME="$HOME"` out of the `env -i`
  line there: `next build` ran without it on 2026-11-15.
- With `CI=true` the config starts the server on port 3000 and will not
  reuse one. When another process holds the port (`lsof -nP -iTCP:3000
-sTCP:LISTEN`), do not stop it: it is not yours. Build with
  `NEXT_PUBLIC_BASE_URL` and `NEXT_PUBLIC_HOST_NAME` on a free port, and run
  through a throwaway config that spreads `playwright.config.ts` and
  overrides `use.baseURL`, `webServer.url` and the `PORT`, `AUTH_URL` and
  `NEXT_PUBLIC_BASE_URL` of `webServer.env`
  (`playwright test --config <file>`). Delete the file afterwards. The
  database variables come from the spread config and stay as they are.
- Give the build the CDN address itself
  (`NEXT_PUBLIC_CDN_DOMAIN=https://cdn.fakefourrecords.com`), not `''`. An
  empty value keeps the env file out, but the image address code takes it as
  set and fails with `Invalid URL`. On 2026-12-21 that failed 57 tests.
- Two workers, as above, for the whole suite too. With six, the server took
  20 seconds to answer a static file on 2026-12-21 and eight admin specs timed
  out; the same files passed in 36 seconds with two.
- `--repeat-each` with several workers runs copies of one test at once.
  A spec that edits one seeded row (`admin-video-artist-review.spec.ts`)
  then collides with itself; that failure is the stress, not the bug (see
  `stress-repro-limits.md`). Confirm with a CI-shaped run of the different
  neighbouring specs.

When the failure still does not reproduce, read the CI trace (`*.trace`
action logs and DOM snapshots, `*.network` request times, screencast
frames) for the event that lands just before it. Then make that event
happen on purpose and watch it cause the failure, before the spec is made
to wait for its visible result.

On 2026-10-04 the featured-artists popover of the video form closed in CI,
and the timeline was read as the review section's debounced name lookup
landing; 120 local runs on both servers passed. The specs were made to
wait for the lookup's chip. The lookup was never made to land under the
popover. On 2026-12-24 it was, and the popover stayed open: see
[a closed popover hands focus back after it is gone](a-closed-popover-hands-focus-back-after-it-is-gone.md).
