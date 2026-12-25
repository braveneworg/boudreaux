# A placed request that never runs leaves its stand-in queued

A placed case (`src/test-utils/contract-db/placed-request.ts`) often pauses
the competing request with a one-shot stand-in: `publish` waits on a promise
that the placed request resolves. The stand-in is used only if the code
under test reaches the placed point. When the lock the case proves is
missing, or the behaviour is not there yet, it may never get that far. The
stand-in then stays queued (`clearMocks` clears calls, not queues; see
`unconsumed-once-mocks-leak.md`), the tests are shuffled, and the next case
that publishes takes it and waits on a promise nobody resolves.

On 2026-12-24, `board-attachment-draft-remove-race.contract.spec.ts` was run
against the production code of `origin/main`, to record which cases fail
without the change. Four failed on their assertions. A fifth, which passes
on `origin/main` when run alone, timed out: the removal was refused before
it sent a mark, the placed request never ran, and the stand-in for `publish`
waited in the next case. The red run named the wrong case, for a reason
that had nothing to do with it.

- A case that queues a one-shot stand-in for a placed request takes it back
  in a `finally` (`mockReset()` on that stand-in), resolves the promise it
  waits on, and awaits the request it started, so nothing of it outlives
  the case.
- Run a placed spec against the code without the change, the whole file,
  before trusting its red run. Every case must fail on its own assertion or
  pass; a timeout is a leak until shown otherwise.
- Run it under a few seeds (`--sequence.seed=17`) with and without the
  change. The default order hides which case the leak lands on.
