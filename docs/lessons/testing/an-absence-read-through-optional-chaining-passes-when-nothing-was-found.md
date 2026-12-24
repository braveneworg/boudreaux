# An absence read through `?.` passes when nothing was found

On 2026-12-24 a case of `vitest.config.spec.ts` had to prove that the
config gives the `db-contract` project no `DATABASE_URL`. It found the
project by name and expected `db?.test?.env?.DATABASE_URL` to be
`undefined`. Had the lookup found nothing (the project renamed, or
`VITEST_DB_SPECS` not stubbed, which leaves the project out), the chain
would have given `undefined` too, and the case would have passed having
looked at nothing. It was seen on reading the case back, before its first
commit.

Rules:

- A case that expects `undefined` at the end of a `?.` chain also asserts
  something that holds only when the start of the chain was found: here
  that the project is in the list, in the same object as the absence.
- Or pin the whole list, each name beside its value, so a project that is
  missing shows as a shorter list.

See [an absence is asserted where the thing would show](an-absence-is-asserted-where-the-thing-would-show.md).
