# A contract spec builds no index of its own

MongoDB takes an exclusive lock on a collection while it builds an index
there. A transaction waits 5 ms for a lock, then fails with `LockTimeout`
(error 24). Contract spec files run at the same time on one database, so an
index one file builds in `beforeAll` can fail a transaction in another.

On 2026-12-21 the CI job of PR #998 failed in `board-writes.contract.spec.ts`,
which the pull request did not touch. The sign-in specs, merged the same day,
built `User_email_key` while five members posted in one topic. A local
database already has the index, so nobody saw it there, and running the four
files together on an empty database passed 12 times out of 12.

Building an index on `User` in a loop beside the board spec failed the same
test with the same error in 2 runs of 3. The same loop on another collection
failed nothing.

Rules:

- List the index in `src/test-utils/contract-db/unique-indexes.ts`.
  `setupIndexes.db.ts` builds them all once, before any spec runs.
- When a spec fails in CI that the change does not touch, name what holds the
  lock and force it locally. Do not run the job again and hope.
