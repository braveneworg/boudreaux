# packages/data-models/ — Schemas

- How every model is stored in MongoDB: its Mongoose schema, collection name,
  indexes and delete rules (ADR-0036). No connection, environment variable or
  credential belongs here: `applyDeleteRules` (`src/apply-delete-rules.ts`)
  applies the rules on the connection and in the session its caller hands
  it, and `toRow` and `toPartialRow` (`src/read-row.ts`) read a stored
  document as its row. The application and the database tools call both
  modules; the webhook Lambda deletes nothing, and reads ids with
  `toPartialRow`. None of the three walks the rules or converts a document
  by hand. Inside the app only `src/lib/repositories/` and
  `src/lib/mongoose.ts` import it; lint enforces that, and CI fails if it
  reaches the browser bundle.
- Define a model with `defineModel` (`src/kit.ts`), its fields with the
  builders in `src/fields.ts`, and list it in `src/registry.ts`. A relation
  needs its entry in `src/delete-rules.ts`: nothing else cascades, restricts
  or clears it. The specs name what a new model still misses.
- A `*.contract.spec.ts` here runs only under `pnpm run test:db`, against
  the dockerized MongoDB, on a connection the spec opens itself
  (`test-utils/contract-support.ts`, which is not part of the package).
- `pnpm run db:indexes` creates the declared indexes, `pnpm run seed` fills
  the dev database (`scripts/seed/`). Run either only with `DATABASE_URL`
  scoped to the command and pointing at the dockerized MongoDB
  (`localhost:27018`); worktrees carry real `.env*` copies. Read the isolation
  rules in [`e2e/AGENTS.md`](../../e2e/AGENTS.md) first; they are a hard
  constraint.
- `scripts/seed/seed.ts` runs under plain `tsx`, so it must not import any
  module that imports `server-only` (services, repositories, `@/lib/mongoose`,
  the logger) — it writes through `scripts/database/open-database.ts`, as the
  maintenance scripts and the E2E specs do.
  `scripts/seed/seed.spec.ts` walks its import graph and enforces this. The fix is
  never to remove `server-only` or to run the seed under the React Server
  export condition.
- Production gets its indexes from the deploy: `deploy.yml`'s `schema-push`
  job runs the index script before the roll when this package changed
  (ADR-0012). It only adds. An index that would have to be dropped fails the
  deploy, and is dropped by hand.
- A collection's name, or a stored field's shape, changes only with a data
  migration: production's documents sit under it.
- Every version must be readable by the version before it (expand, then
  contract). A PR may add fields and indexes and start writing new shapes;
  it never removes a field, changes a field's type, renames a collection, or
  drops an index in the same version that stops writing the old shape. The
  removal ships one version later, once the version before it already
  tolerates the absence. This is what makes a one-step rollback safe: the
  rollback changes nothing in the database (ADR-0021), and its schema
  tripwire stops on exactly the changes this rule forbids.
- Load `docs/lessons/mongo/` before query or seed changes.
