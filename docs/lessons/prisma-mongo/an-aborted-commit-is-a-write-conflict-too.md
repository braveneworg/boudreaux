# An aborted commit is a write conflict too

On 2026-12-19 the Database Contract Specs failed twice on CI in an hour,
once on main after a merge and once on a pull request, in two different
specs of `board-writes.contract.spec.ts`: a reply counted on its topic, and
five members voting on one message at once. Both died with Prisma's
`P2028`: "Transaction API error: Transaction with { txnNumber: 8 } has been
aborted." The stack ended in the transaction's own commit, not in a model
operation. Forty local runs of the contract project on Docker Mongo never
showed it.

`retryOnWriteConflict` ran a transaction again only on `P2034`, Prisma's
code for MongoDB's WriteConflict. MongoDB's NoSuchTransaction, "has been
aborted", is the other face of the same race: the server gave the
transaction up before the commit arrived. MongoDB labels both
`TransientTransactionError`, and its rule for both is the same: nothing was
written, run the whole transaction again. Prisma reports the second under
`P2028`, the code it also uses for a transaction that ran out of time.

A repository on Mongoose needs no such retry of its own: `runTransaction`
(ADR-0036) hands the work to the driver's `withTransaction`, which reads the
label and runs it again for both. The rules below are for code that retries by
hand.

Rules:

- A retry for MongoDB transactions answers both: `P2034`, and `P2028` whose
  message says "has been aborted". Not every `P2028`: an expired
  transaction may have run long for a reason a retry repeats.
- A contract spec that races writers is the only place this shows before
  production. When one fails once on CI and never locally, read the stack
  for where the transaction failed before calling it a flake: a failure in
  the commit is a race the code must answer.
