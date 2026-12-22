# A gate's filter needs a probe on Mongo, not only a mocked spec

A repository spec with a mocked model proves which filter was sent. It
cannot prove what MongoDB matches, and the two are easy to confuse whenever a
field may be absent (see `an-absent-field-reads-as-null-in-a-filter.md`), or
when clauses are combined.

The credit-confirmation gate (ADR-0015, 2026-09-26) combined three such
fields, and ADR-0016 (2026-09-28) then took the roster out of the rule. Both
were probed on the Docker Mongo before they were committed, with one
prefixed row for each combination. The rule as it stands:

| Row                                           | Public | Awaiting | Stays hidden |
| --------------------------------------------- | ------ | -------- | ------------ |
| published, active (`deletedOn` absent / null) | yes    | no       | no           |
| published, inactive                           | yes    | no       | no           |
| `publishedOn` absent, or `null`               | no     | yes      | no           |
| unpublished, inactive                         | no     | yes      | no           |
| published and `deletedOn` set                 | no     | no       | yes          |
| unpublished and `deletedOn` set               | no     | no       | yes          |

ADR-0016 also removed `isActive` from the artist. A field dropped from the
schema stays in the stored documents: a read leaves it out (`toRow`), but a
filter that names it is refused.

Rules:

- Spell every null-safe clause with the kit in
  `src/lib/repositories/_internal/filter-kit.ts` (`isUnset`, `isPresent`,
  `allOf`), inside a fragment module (`release-filter`, `artist-filter`,
  `digital-format-filter`, …). A repository method composes fragments; it
  never writes a null test by hand.
- Two clauses that hold the same key do not survive a spread into one
  object: the second replaces the first. Combine them with `allOf`.
- Every fragment module has a `*.contract.spec.ts` beside it that seeds one
  row per absent/null/set combination of each field it reads and asserts the
  result set of each fragment on the Docker Mongo. `pnpm run test:db` runs
  them (the `db-contract` vitest project, CI job `Database Contract Specs`);
  the unit shards never see them. A new gate is not committed until its
  contract case passes there.
- Repository specs assert fragment identity
  (`toEqual(releaseFilter.notDeleted)`), not its literal: the fragment's shape is
  the contract spec's job.
- `pnpm run test:db` scopes `DATABASE_URL` to `localhost:27018`
  (`boudreaux-contract`) and `setupTests.db.ts` refuses any other URL; rows
  are prefixed with `__contract:<uuid>:` and deleted in `afterAll`. Follow
  `e2e/AGENTS.md` for the Docker Mongo itself.
