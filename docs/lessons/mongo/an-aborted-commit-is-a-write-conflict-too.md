# An aborted commit is a write conflict too

On 2026-12-19 the Database Contract Specs failed twice on CI in an hour, in
two different specs of `board-writes.contract.spec.ts`: a reply counted on its
topic, and five members voting on one message at once. Both died with
"Transaction with { txnNumber: 8 } has been aborted", in the transaction's own
commit and not in an operation. Forty local runs never showed it.

The retry of the time ran a transaction again only on MongoDB's
WriteConflict. NoSuchTransaction, "has been aborted", is the other face of the
same race: the server gave the transaction up before the commit arrived.
MongoDB labels both `TransientTransactionError`, and its rule for both is the
same: nothing was written, run the whole transaction again.

Rules:

- Use `runTransaction`
  (`src/lib/repositories/_internal/transaction.ts`). The driver's
  `withTransaction` under it reads the label and retries both. A repository
  needs no retry of its own.
- Do not catch or translate an error inside the work: that hides the label.
- A contract spec that races writers is the only place this shows before
  production. When one fails once on CI and never locally, read the stack
  for where the transaction failed before calling it a flake: a failure in
  the commit is a race the code must answer.
