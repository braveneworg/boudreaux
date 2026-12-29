# A spy on a shared logger hears every listener

A spec that spies on a logger sees what every part of the process logs
there, not only the code under test.

`database-observability.contract.spec.ts` starts a slow-operation log with a
threshold of 0, makes six kinds of call, and expected `loggers.database.warn`
to have six "Slow query" warnings. On 2026-12-29 (UTC) it had seven in CI
(PR #1059, a branch with no database code): `updateOne` was there twice,
one after the other.

The application starts a slow-operation log of its own on the first use of
its connection (`logSlowOperationsOnce` in `src/lib/mongoose.ts`). It
listens on the same Mongoose channels and warns through the same logger,
for calls of 200 ms or more. It subscribed first, so its warning of a call
comes just before the spec's. The test took 297 ms in CI. That fits one
call of 200 ms or more; the old assertion kept no durations, so it was not
measured. Locally no call is that slow, and the spec passed 25 times in a
row.

Running the old spec with `SLOW_QUERY_MS` set to 1 made the application's
log report nearly every call, and the spec failed four times out of four.

The spec now counts the warnings that carry its own threshold. It also
starts a second log, with a threshold under 0, to stand in for the
application's: that one warns of every call on any machine. With the count
taken over every warning again, the spec failed five times out of five.

Rules:

- When a spec reads a shared sink (a logger, a diagnostics channel, an
  event bus), count only the entries that are the code under test's own.
  Find them by something they carry: here, the threshold in each warning.
- A failure that needs a slow machine is not random. Name the threshold
  that the slow machine crossed, and cross it on purpose to reproduce it
  (see also `a-contract-spec-builds-no-index.md`).
- Put the condition in the spec in a form that does not depend on time. A
  threshold of 1 ms still lets a call of under half a millisecond through.
