# src/lib/ — Server layer

Read with [`src/AGENTS.md`](../AGENTS.md).

- `actions/` — Server Actions, `'use server'` at top. Every action validates
  its args with Zod, wraps work in `try`/`catch`, and revalidates as needed.
- `repositories/` — ALL database access lives here, through Mongoose (repository pattern); keep DB
  logic out of components and routes. Multi-step writes run in
  `runTransaction`, deletes go through the delete rules
  (`_internal/delete-records.ts`, which has the schema package apply them),
  rows are read with the package's `toRow`, and filters are built
  from the `_internal/` fragments. Load `docs/lessons/mongo/` before
  query or seed work.
- A repository is declared through `repository({...})`
  (`repositories/_internal/repository.ts`, ADR-0037), which translates every
  method's failure into a `DataError`. Its file exports that declaration
  and types, no other value. No method takes a session. Behind a
  repository's edge no query is wrapped, and `runTransaction` lets a
  failure through as it was thrown. A `catch` there holds what was thrown:
  the driver's error, Mongoose's, the schema package's `DeleteRefusedError`
  around a delete, or a `DataError` the code inside built. One that reads
  a failure's code reads it through `toDataError(error)`, which answers
  for all four. `repositories/repository-seam.spec.ts`
  fails on a repository declared any other way.
- `services/` — business logic; components stay presentation-focused.
- `decorators/` — `withAuth`, `withAdmin`, `withRateLimit`; gate every
  protected route through them. Server Actions cross the action gate,
  `gateAction` (`auth/action-gate.ts`), or say they are public with
  `// action-gate: public: <reason>` on the line after `'use server'`;
  `scripts/check-server-action-gates.spec.ts` enforces it.
- `validation/` — Zod schemas for all external input.
- Mark server-only modules with `'server-only'` (specs mock it:
  `vi.mock('server-only', () => ({}))`).
