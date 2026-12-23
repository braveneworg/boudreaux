# A batch write is cast, not validated

`mongoose.set('runValidators', true)` (`packages/data-models/src/kit.ts`)
makes every update a query sends pass the schema's validators, which is
ADR-0036's "every update is validated". `Model.bulkWrite` is no query: it
casts each `updateOne` to the schema (a 64-bit field is stored as one, an
unknown field is refused) and runs no validator, whatever the setting.

On 2026-12-23 the playlist reorder moved from one `updateOne` for each item
to one `bulkWrite`, to save 199 round trips on a full playlist. It was the
first `bulkWrite` in a repository. The unit and contract specs passed, and
the code review found that the write no longer went through the validators.
Nothing wrong could be stored there: the one value written is a position in
the list given. Nothing said so either.

Rules:

- Before a repository sends a `bulkWrite`, list what each update sets and
  check that no validator (required, an enum's list, a minimum) guards it.
  Where one does, send the updates as queries, or check the values first.
- Say in the method's comment that the batch is not validated, and why
  that is safe for the values it writes.
- Give it a contract case that reads the stored documents with
  `readDocuments` and asserts the stored type, so the cast is held.
- A batch answers `matchedCount`, not an error, when an update finds no
  row. Compare it with the number sent and throw inside the transaction,
  where `orFail()` did it for a single update.
