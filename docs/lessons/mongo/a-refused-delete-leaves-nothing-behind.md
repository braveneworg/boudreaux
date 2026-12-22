# A refused delete leaves nothing behind, and a delete of many follows the rules

MongoDB enforces no delete rule. `deleteRecord` and `deleteRecords`
(`src/lib/repositories/_internal/`) apply the table in
`packages/data-models/src/delete-rules.ts`, the way the library before them
did, which was probed on 2026-12-20:

- **A delete of many applies the rules** exactly as a delete of one does. One
  restricted row refuses the whole call, and the rows beside it that nothing
  points at are kept too.
- **A refused delete leaves nothing behind.** It runs in one transaction.
- **Set null stores `null`**. It does not remove the field.
- **A refusal** reaches callers as a `DataError` with the code `VALIDATION`.

Rules:

- Delete a record other rows can point at through those functions, never
  with a model's own `deleteOne` or `deleteMany`: those apply no rule.
  `delete-seam.spec.ts` fails on one.
- A new relation needs its rule in the package's table and in the contract
  specs' own, `src/test-utils/contract-db/delete-rules.ts`.
  `delete-rule-parity.spec.ts` fails when the two differ; nothing can notice
  a relation that is in neither.
- The driver applies none of this: see
  `testing/contract-specs-seed-through-the-driver.md`.
