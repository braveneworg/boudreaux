# A change of write order is surveyed by running every spec, not by reading for it

On 2026-12-25 the delete rules moved into the schema package (card 9 of the
architecture review of 2026-12-23), and the walk changed from "the rows
below first, each by its id" to "the record first, the rows below by their
link". Before building it, the specs that pinned the old order were listed
for the owner by reading: the unit specs that queue fakes for a delete, and
one contract case, the tour delete that fails "at the tour itself".

The list was short by one. `release-delete.contract.spec.ts` fails the
release's own delete and asserts what the transaction saw at that moment:
every row below already gone. Nothing in its text says "children first";
it says "its final step". It was found only when the whole contract suite
ran against the new walk. The unit list was wrong the other way: twenty
spec files touch a `deleteMany` fake, and four cases failed.

Rules:

- Before telling anyone which specs a change of order or of filter shape
  will touch, make the change in the roughest form that runs, and run the
  unit suite and the contract suite against it. The failures are the list.

  ```bash
  pnpm run test:run
  DATABASE_URL='mongodb://localhost:27018/<a database of your own>?replicaSet=rs0' \
    VITEST_DB_SPECS=1 pnpm exec vitest run --project db-contract
  ```

- A case that fails a step "last" or "finally" pins an order as surely as
  one that says "first". Search for the step a spec fails at, not only for
  the words for order.
- A spec that still passes may pass for less: a fake queued for a call that
  is no longer made is never asked for. Read the queued answers of the
  cases beside the ones that failed.
