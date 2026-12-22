# An update that changes nothing conflicts with nobody

Several transactions write a row first so that two of them on that row
conflict and run in turn: a tour's images under their cap, a member's one
draft, a message's votes. They used to write `updatedAt: new Date()`. When
the stored stamp already held that millisecond, the update changed nothing,
MongoDB skipped it, and the transactions no longer conflicted. On
2026-12-22 the Database Contract Specs failed on CI (run 50930469582):
three confirms raced past a cap of two, because the seed had stamped the
tour in the same millisecond as the race.

Rules:

- A write meant to make transactions conflict must change the document
  every time. Use `claimRow` (`src/lib/repositories/_internal/claim-row.ts`),
  which stamps `now`, or one millisecond past the stored stamp.
- A race case pins the clock to the row's own stamp
  (`vi.useFakeTimers({ now, toFake: ['Date'] })`), or it passes on most runs
  by luck. Race more than one round: one round caught the defect 9 times in 10.
- A race spec that fails once on CI and never locally is a race in the code
  until shown otherwise. Read what the failing assertion counted before
  calling it a flake.
