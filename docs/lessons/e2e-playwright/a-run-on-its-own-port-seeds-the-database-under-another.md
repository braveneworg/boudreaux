# A run on a port of its own seeds the database under another run

A local E2E run holds port 3099, and `playwright.config.ts` refuses to start
beside it (`reuseExistingServer: false`). That refusal is also what keeps two
local runs off each other's rows. Every run begins with the global setup,
which empties every collection of the Docker database and seeds it again
(`seedTestDatabase` in `e2e/helpers/seed-test-db.ts`).

On 2026-12-29 a session in another worktree was running board specs, one run
after another, while a new spec for the topic list was being checked here. A
run started here was refused on the port before its global setup ran: its
log held the port error and no "Global setup complete".

The way round a held port in
[reproduce on a local production build](reproduce-on-a-local-production-build.md)
is a throwaway config on another port. With the global setup still in it,
that config would have emptied the database in the middle of the other
session's run.

The config used here left the global setup and teardown out. The other run
had seeded the database. The signed-in pages still worked: `e2e/.auth` held
the storage states of an earlier run in this worktree, and the seeded
sessions' tokens are fixed (`TEST_USERS`). What the other session's run saw
of these runs was not checked.

Rules:

- Before a local E2E run, see who holds the port:
  `lsof -nP -iTCP:3099 -sTCP:LISTEN`, then the holder's folder with
  `lsof -a -p <pid> -d cwd`. A server in another worktree is another
  session's run. Do not stop it.
- Wait for the port, or run on a port of your own through a throwaway config
  that also sets `globalSetup: undefined` and `globalTeardown: undefined`.
  Never seed beside a run.
- Run only specs that write rows of their own that way. A spec that writes a
  value the whole database shares changes it for the other run as well
  ([specs that depend on one global flag](specs-sharing-a-global-flag-share-a-file.md)).
- Such a run needs `e2e/.auth/user.json` and `admin.json`, which only the
  global setup writes. A worktree that has never run the suite has neither:
  its first run waits for the port.
- Delete the throwaway config afterwards, and never commit it.
