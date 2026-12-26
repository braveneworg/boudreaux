# A refused delete is the schema package's error until the repository's edge

Since 2026-12-25 (card 9 of the architecture review of 2026-12-23) the
delete rules are applied by `applyDeleteRules` in `packages/data-models`,
for the repositories' `deleteRecord` and `deleteRecords` and for the
database tools' `remove` and `purge`. Stored documents are read as rows by
the package's `toRow` and `toPartialRow`. Earlier lessons name the modules
that did both before: `scripts/database/removals.ts`,
`src/lib/repositories/_internal/stored-rows.ts` and its
`stored-rows.contract.spec.ts`, now
`packages/data-models/src/read-row.contract.spec.ts`.

What changed for code behind a repository's edge:

- **A refusal is a `DeleteRefusedError` there, not a `DataError`.** The
  package throws it, worded "Cannot remove …" and carrying the rule. The
  edge (`toDataError`) answers it as `VALIDATION`, worded "Cannot delete
  …", so a repository's caller reads what it always read. A `catch` between
  `deleteRecords` and the edge that tests `instanceof DataError` or `.code`
  misses it: read the code through `toDataError(error)`, as for a driver's
  error.
- **The record goes first, and the rows below it by their link.** The walk
  reads every rule, then deletes the record by its id, then each row below
  by the field that names its parent. A unit spec's fakes see
  `{ playlistId: { $in: [id] } }`, not the ids of the items. A cascade with
  no rows still sends its delete, so its fake needs an answer.
- **A spec that fails a delete "at its last step" fails the walk's last
  write,** which is the last rule of the table for that record, not the
  record's own delete.
- **A purge runs in no transaction on purpose.** A row stored while it runs
  goes with the rest only because the rows below go by their link.
  `scripts/database/purge.contract.spec.ts` fails if either changes.
