# A contract spec seeds and checks through the driver, not the library

A contract spec judges the library the repositories use. Rows it creates or
reads back through that same library are judged by the library itself, and
could not judge the one that replaces it (ADR-0036). Until 2026-12-20 (#974)
all 42 specs did that.

`src/test-utils/contract-db/` holds what a spec uses instead:

- `contract-database.ts` seeds, reads, counts and deletes rows by model name.
- `collection-names.ts` is the only place that knows a collection's name.
- `stored-shapes.ts` says how each model is stored. Its contract spec stores a
  row through the library and one through the driver, and compares them.
- `sample-rows.ts` has a row of every model, for a spec that cares that there is
  one and not what it holds, and a seeder that takes its rows out again.
- `data-library.ts` and the `library-*.ts` files are the only ones that know the
  library. Use them for a bare `where` fragment, a delete no repository offers,
  or to make a step of a transaction fail (`failing-write.ts` reports what
  that left). For anything a repository method does, call the repository. Lint
  bans Prisma from the specs.
- `delete-rules.ts` writes out the delete rule of every relation.

Rules:

- The driver runs no delete rules. Delete the children before the parent, the
  ones the repository under test created included. An orphan left behind can
  make a later read of a required relation fail in another spec. `removeSeeded`
  takes out only the rows its own seeder stored, so delete the others by the
  run's prefix, and look in the scratch database once the spec has passed.
- A field named as `undefined` is not stored, even one with a default. That is
  how to seed a document from before the field existed. A field left out gets
  its default.
- A list left out is absent, not `[]`: that is what Prisma's `create` stores.
- A new model needs an entry in each table and a row in `sample-rows.ts`. Name
  every id field in the row, or a missing one goes unseen. A new relation needs
  its rule in `delete-rules.ts`.
- A case for a write that fails part-way also asserts that something was
  written before the failure. Without that it passes on a write that did
  nothing yet, and proves no rollback. `itUndoesEach` in `failing-write.ts`
  does both. The step it fails is named in the specs' own words
  (`StepOperation`): a change of library maps them in `library-transactions.ts`
  and leaves the specs alone.
