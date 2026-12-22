# An absent field reads as null in a filter

An optional field can be stored with a value, stored as `null`, or absent
from the document. A MongoDB filter does not tell the last two apart:

| filter                         | absent | null | set |
| ------------------------------ | ------ | ---- | --- |
| `{ field: null }`              | yes    | yes  | no  |
| `{ field: { $ne: null } }`     | no     | no   | yes |
| `{ field: { $exists: true } }` | no     | yes  | yes |

Until December 2026 the repositories ran on Prisma, where a bare
`{ field: null }` missed the absent rows. Comments, designs and commits from
before then say so. That was the library, not the database.

On 2026-09-27 the repo said two opposite things about `not: null`. A comment
added a redundant clause on the wrong one, and an audit then flagged the
artists index as a leak on the same claim. A probe settled it.

Rules:

- Spell "never set" and "set" with `isUnset` and `isPresent` from
  `src/lib/repositories/_internal/filter-kit.ts`, so the rule has one
  spelling. `$exists` is almost never what is meant.
- Prove null semantics against the Docker Mongo; never argue from a comment.
