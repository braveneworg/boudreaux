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
- `data-library.ts` is the only file that knows the library. Use it for a bare
  `where` fragment, or to make a step of a transaction fail. For anything a
  repository method does, call the repository. Lint bans Prisma from the specs.

Rules:

- The driver runs no delete rules. Delete the children before the parent, the
  ones the repository under test created included. An orphan left behind can
  make a later read of a required relation fail in another spec.
- A field named as `undefined` is not stored, even one with a default. That is
  how to seed a document from before the field existed. A field left out gets
  its default.
- A list left out is absent, not `[]`: that is what Prisma's `create` stores.
- A new model needs an entry in each table and a sample in
  `stored-shape.contract.spec.ts`. Name every id field in the sample, or a
  missing one goes unseen.
