# Deleting a caller orphans what it called

The live chat's removal (2026-12-18) deleted `chat-mention-service` and
`chat-admin-service` and stopped there. Review found what only they had
called still in the tree, each with its specs:
`UserRepository.searchByUsernamePrefix` and `findByUsernames`,
`BannedIdentityRepository.create`, `unban` and `listActive`, the `windowDays`
option of `AbuseReportRepository.listReportedUsers`, and a `banReason` field
on the E2E test user. Typecheck, lint and every test passed over all of it:
a method with a spec and no caller looks alive to each of them.

Rules:

- Before deleting a module, list what it imports from the code that stays.
  After deleting it, grep each of those names for a caller outside the specs:
  `git grep -n 'name' -- src e2e scripts ':!*.spec.ts' ':!*.spec.tsx'`. No
  caller means it goes too, with its tests.
- Do the same for options and fields. A parameter whose every remaining
  caller passes the same constant is orphaned.
- The scan for unused packages does not cover this. It reads `package.json`,
  not the call graph.
- [Grep imports before deleting](grep-imports-before-deleting.md) is the
  other direction: who still uses the thing being deleted.
