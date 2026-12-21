# A library may choose an id that Prisma cannot store

better-auth 1.7 stores some verifications under an id of its own, 43
characters long. Our `Verification.id` is an ObjectId, and Prisma refuses any
other string (`Malformed ObjectID`). From #729 (2026-09-12) to 2026-12-20,
every magic link of a user whose email was not verified answered an error:
each signup by email, and each guest buyer.

Nothing caught it. The unit specs mock the adapter, the startup schema check
compares field names and not id formats, and the only E2E spec to open a link
opened a made-up one.

better-auth's MongoDB adapter, used since #982, stores such an id as text.

- After an upgrade of better-auth, run `src/lib/auth-*.contract.spec.ts`
  (`pnpm run test:db`): they sign in through the real library on a real MongoDB.
- Test a sign-in to its end, as a user who is new and as one who is stored but
  not verified. The two take different paths.
- A field a database hook sets must be named in `userAdditionalFields`.
  better-auth drops any other without a word.
