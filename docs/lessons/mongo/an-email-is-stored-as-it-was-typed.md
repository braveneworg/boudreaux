# An email is stored as it was typed

On 2026-12-28 the admin's moderators page learned to name a user by their
email. The lookup lower-cased what the admin typed and matched it exactly,
under a comment that said sign-in stores an email in lower case. That was
taken from how the sign-in library reads an email, and no writer in this
repository was read. `signup-action.ts` and `change-email-action.ts` both
store the address as the user typed it, and no schema lower-cases it. A
user who signed up as `Ann@Example.com` would have been answered "No user
has that email." The unit specs passed: they stood in for the repository,
and asserted the lower-cased filter that was sent. The code review found
it by reading the two actions.

Rules:

- Before a lookup assumes a stored form (a case, a trim, a prefix), read
  every writer of the field: `git grep -n "<field>" -- src/lib/actions
src/lib/repositories`. What a library does on its own paths says nothing
  of the rows this code wrote.
- A user's email is matched with `equalsText`
  (`src/lib/repositories/_internal/filter-kit.ts`), never by changing the
  case of what was typed. `UserRepository.findRolesByEmail` does.
- The unique index on `email` tells capitals apart, so two accounts can
  hold one address. A lookup whatever the case reads two rows and refuses
  when it gets both. It does not pick one.
- A lookup by text gets a case in `text-search.contract.spec.ts`, where
  the database answers. A spec with a mocked model proves only the filter.
