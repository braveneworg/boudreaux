# A call added behind a catch is stood in for in every caller's spec

On 2026-12-24 `BoardMemberService.removeModerator` gained a call into the
draft module, which reads the member's draft from the attachment
repository. The work runs inside `boardAttachmentCleanup`, which logs a
failure and never throws. `board-member-service.spec.ts` stood in for no
attachment repository, so its case "returns a moderator to a plain member"
reached the real one.

Locally the unit run has no `DATABASE_URL`: the model threw at once, the
wrapper caught it, and the case passed. The gate, the pre-commit hook and
the pre-push hook were all green. CI's unit job sets a database URL nothing
answers on, so the same read waited for a connection and the case timed out
at 5 s (PR #1021, shard 2; shard 1 was cancelled with it). The two other
callers had been given the stand-in when the same thing was seen in their
specs; this one was put back as it was to stay under the line limit, and
never looked at again.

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

- A spec that grows past the line limit is split. It is not put back.

See `docs/lessons/testing/not-tothrow-proves-nothing-where-errors-are-caught.md`.
