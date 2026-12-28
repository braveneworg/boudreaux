# A call added behind a catch is stood in for in every caller's spec

On 2026-12-24 `BoardMemberService.removeModerator` gained a call into the
draft module, which reads the member's draft from the attachment
repository. The work runs inside `boardAttachmentCleanup`, which logs a
failure and never throws. `board-member-service.spec.ts` stood in for no
attachment repository, so its case "returns a moderator to a plain member"
reached the real one.

Locally the unit run had no `DATABASE_URL` then: the model threw at once,
the wrapper caught it, and the case passed. The gate, the pre-commit hook
and the pre-push hook were all green. CI's unit job set a database URL
nothing answers on, so the same read waited for a connection and the case
timed out at 5 s (PR #1021, shard 2; shard 1 was cancelled with it). The
two other callers had been given the stand-in when the same thing was seen
in their specs; this one was put back as it was to stay under the line
limit, and never looked at again.

Rules:

- When a service gains a call to another module, list every spec that
  runs that service for real (`git grep -l "from './<service>'" -- '*.spec.ts'`)
  and give each a stand-in at the new module's boundary, here
  `findDraftOf: vi.fn(async () => null)`.
- A green local run proves nothing about work that is caught and logged.
  Make the catch throw for one run and read what fails: only the cases
  that say "never fails" should.

  ```bash
  # in boardAttachmentCleanup's catch, add `throw error;`, then:
  pnpm exec vitest run src/lib src/app/api
  # every failure but the "never fails …" cases is a boundary not stood in
  # for; restore the file afterwards
  ```

- A path that never throws needs its spec to assert that the work
  happened. "Nobody holds a draft" is an arrangement, not a result: the
  case asserts that the draft was asked for
  (`findDraftOf.mock.calls` equal to `[[USER_ID]]`), so a failure the
  catch swallowed can no longer pass as success.
- Since then every unit project runs on one address that nothing answers
  on and that cannot be a real database, `UNIT_DATABASE_URL` in
  `vitest.config.ts` (`localhost:1`), whatever the shell exports. A local
  run and CI now fail alike: the case times out at 5 s in both. Before
  pushing a change that adds a read behind a catch, run the whole suite
  locally (`pnpm run test:run`). CI stops at the first failure
  (`bail: 1`), so one timeout there can hide others. The local run does
  not stop.

- It happened again on 2026-12-28. `restoreBoardMemberAction` gained a
  `logSecurityEvent` call, and its own spec stood in for the audit log.
  `board-action-signals.spec.ts` calls the same action with the real one,
  which threw on that spec's partial logger, and the action's catch turned
  the throw into "tells the open boards, 0 times". Before adding a call to
  an action, find every spec that calls the action
  (`grep -rl <action> src | grep spec`), not only the spec beside it.

- A spec that grows past the line limit is split. It is not put back.

See `docs/lessons/testing/not-tothrow-proves-nothing-where-errors-are-caught.md`.
