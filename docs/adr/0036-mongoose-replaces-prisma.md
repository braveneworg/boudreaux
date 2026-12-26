# ADR-0036: Mongoose replaces Prisma

- **Status**: Accepted. The owner settled the choices below on 2026-12-19,
  and update validation on 2026-12-21. It takes effect in production with
  the switch (#985); until that deploys, Prisma is what runs there. Amended
  2026-12-25 (card 9 of the architecture review of 2026-12-23): the schema
  package applies the delete rules and reads a stored document as its row,
  where the application and the database tools each did both themselves.
- **Date**: 2026-12-19

## Context

Support for Prisma ORM 6 ended on 19 November 2026
([release status](https://www.prisma.io/docs/orm/release-status)). Prisma 7
has no MongoDB support. Prisma 8 is a release candidate whose MongoDB
support is planned as Early Access, without cascade deletes, transactions
or relation filters. The application would have to rewrite those parts to
move to Prisma 8 as well.

Prisma does more here than send queries. MongoDB has no foreign keys, so
Prisma emulates the action of every relation, including the ones whose
action is never written down: a required relation defaults to `Restrict`
and an optional one to `SetNull`. The schema has 58 such relations: 28 that
cascade, 20 that restrict, 10 that set null (29 and 19 when this was
written; #987 made deleting a venue with tour dates a restrict). There are
27 transactions.

## Decision

**The application, the sign-in library's adapter, the Stripe webhook, the
seed, the kept scripts and the E2E helpers move from Prisma to Mongoose 9
in one branch, and Prisma is removed.**

- **Proof first.** Before the branch, the contract specs on main stop
  seeding through Prisma and use the MongoDB driver, and they grow to cover
  all 58 **delete rules** and all 27 transactions. The same specs then pass
  before and after the switch.
- **One branch, one repository group per commit.** Both libraries are
  present until the last commit removes Prisma. Changes to the schema and
  the repositories are frozen on main while the branch is open.
- **Schemas live in `packages/data-models`.** It holds shapes, indexes and
  delete rules, and no connection, environment variable or credential. It
  also reads a stored document as its row (`toRow`, `toPartialRow`), which
  needs no connection: the application, the tools and the webhook Lambda
  each call it. The
  connection is `src/lib/mongoose.ts`, which keeps `server-only`. Lint lets
  only the repositories and that file import the package inside the app, and
  CI fails if any of it reaches the browser bundle.
- **Delete rules are one typed table, applied by one function** of the
  schema package, `applyDeleteRules`. Its caller hands it the connection it
  opened and the session of the transaction it started: the package still
  holds neither. The application calls it inside a transaction and its
  repositories' edge answers a refusal as `VALIDATION`. The seeds, scripts
  and end-to-end specs cannot load the server-only repositories, so
  `scripts/database` calls it for them, inside a transaction too, and can
  also have it take the rows that would refuse a delete, in no transaction.
  The webhook Lambda deletes nothing. Mongoose hooks are not used: document
  and query deletes fire different hooks, and a write that bypasses Mongoose
  fires none.
- **Filters with an unknown field throw.** By default Mongoose may drop or
  pass on such a field, and a dropped one widens a delete.
- **Every update is validated,** as every create is. Mongoose checks only
  creates by default. The option is set once, where the models are defined
  (`runValidators` in `packages/data-models/src/kit.ts`).
- **The hand-written domain types stay the source of truth.** Compile-time
  checks bind each schema to them, and reads return plain objects (`lean`).
- **Related records are filtered with two queries.** `$lookup` is used only
  where paging, sorting or a long id list needs it, and
  `check-query-plans` covers each one.
- **A script replaces `prisma db push`.** It creates missing indexes and
  stops the deploy when one would be dropped. Schemas keep the index names
  Prisma gave, after the renames too, so no index is built again.
  Mongoose's own index creation is off.
- **Collections are renamed** to readable plurals set in every schema
  (`User` to `users`, `ArtistBioImage` to `artistBioImages`). Documents keep
  their field shapes, and no `__v` is written.
- **Leftovers are cleaned up during the switch:** orphaned rows, fields the
  schema no longer names, and the collections of models nothing uses. The
  owner approves the counts first, and what is removed is saved to a file.
  An orphaned purchase is reported and never deleted.
- **The switch is a scripted runbook the owner starts,** in a maintenance
  window with the webhook paused: back up, rename, clean up, check, deploy,
  smoke test, reopen. It is rehearsed, with the way back, on a local copy of
  production data. A deploy of the new version refuses to run while the old
  collection names exist.

## Considered options

- **Stay on Prisma 6.** It keeps working, but no vulnerability or
  incompatibility in it will be fixed.
- **Prisma 8.** The same rewrite, onto MongoDB support that still changes
  between release candidates.
- **MikroORM.** Stronger result types. Those matter only inside the
  repositories, since everything above them uses the hand-written types, and
  it is far less widely used.
- **The MongoDB driver alone.** One library fewer, but the application would
  have to build its own schema layer to share between the app, the webhook
  and the scripts.
- **Both libraries in production, one repository group per deploy.** Smaller
  steps, each with a one-step rollback. The owner chose one switch.

## Consequences

- A rollback across the switch is not code only, which amends
  [ADR-0021](0021-a-rollback-is-code-only-and-targets-a-version-tag.md): the
  renames are reversed first. The older version is expected to run on the
  cleaned data, and the rehearsal has to prove it.
- [ADR-0012](0012-deploy-pushes-the-prisma-schema-when-it-changes.md) is
  amended in the branch: the gate watches the schema package, and the index
  script takes the place of `db push`.
- The webhook Lambda deploys on its own when a change merges. Old and new
  code must never run side by side across the renames, or a purchase could
  be written to a collection the other side does not read. Its workflow
  refuses to deploy while the old names exist, as the app's does. Three
  paths have no such check, and the switch runbook has to close them: the
  automatic step back to the images on the host after a failed deploy,
  `scripts/manual-deploy.sh`, and `scripts/force-container-refresh.sh`,
  which start whatever `latest` names.
- Repository unit specs are rewritten to mock Mongoose. A mock proves the
  filter that was sent, not what MongoDB matches, so the contract specs stay.
