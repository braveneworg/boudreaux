# A new collection name must not be created before the rename

MongoDB makes a collection on the first write to it, and on the first index.
A rename onto a name that exists is refused. So if new code, or the index
script, reaches the database before the collections are renamed, it leaves
empty collections under the new names, the application starts on them as if
nothing were stored, its health check passes, and the rename then fails.

Rules:

- Anything that ships code with new collection names first runs
  `scripts/check-collection-names.ts`, before the index step and whether or
  not the schemas changed (ADR-0036).
- That holds for every path to production: the webhook deploys by itself at
  the merge, before CI has finished.
- An older version reads the old names. A rollback across a rename needs the
  rename reversed first, and `schema-rollback-tripwire.sh` stops it.
