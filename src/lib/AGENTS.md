# src/lib/ — Server layer

Read with [`src/AGENTS.md`](../AGENTS.md).

- `actions/` — Server Actions, `'use server'` at top. Every action validates
  its args with Zod, wraps work in `try`/`catch`, and revalidates as needed.
- `repositories/` — ALL database access lives here, through Mongoose (repository pattern); keep DB
  logic out of components and routes. Multi-step writes run in
  `runTransaction`, deletes go through the delete rules, and filters are built
  from the `_internal/` fragments. Load `docs/lessons/mongo/` before
  query or seed work.
- A repository is declared through `repository({...})`
  (`repositories/_internal/repository.ts`, ADR-0037), which translates every
  method's failure into a `DataError`. Its file exports that declaration
  and types, no other value. No method takes a session. A module
  that only declared repositories reach wraps no query in `runQuery`, and a
  `catch` there that reads a failure's code reads it through
  `toDataError(error)`: what it catches is the driver's error, unless it
  came through `runTransaction` or a module shared with a repository not
  yet declared, and `toDataError` answers for both. The repositories listed
  in `NOT_YET_DECLARED` (`repositories/repository-seam.spec.ts`) still wrap
  each query in `runQuery`, outside any transaction, until their stage
  moves them; a new repository is written declared.
- `services/` — business logic; components stay presentation-focused.
- `decorators/` — `withAuth`, `withAdmin`, `withRateLimit`; gate every
  protected route through them. Server Actions cross the action gate,
  `gateAction` (`auth/action-gate.ts`), or say they are public with
  `// action-gate: public: <reason>` on the line after `'use server'`;
  `scripts/check-server-action-gates.spec.ts` enforces it.
- `validation/` — Zod schemas for all external input.
- Mark server-only modules with `'server-only'` (specs mock it:
  `vi.mock('server-only', () => ({}))`).
