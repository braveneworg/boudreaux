# A worktree met at the start may be merged already

A session can open inside a worktree that an earlier session made. The
notes may say that its pull request is open. Both can be out of date.

On 2026-12-28 a session opened in the worktree of
`feat/board-attach-button-right`, with a note that said PR #1058 was open.
The owner asked for a follow-up to that work. The pull request had been
merged an hour before: `git log HEAD..origin/main` showed its squash commit
and the release after it. Work on that branch would have been built on
commits that `main` no longer had, and pushed to a branch whose pull
request was closed.

Rules:

- Before the first edit, `git fetch origin main` and read
  `git log HEAD..origin/main --oneline`. If the branch's own change is in
  that list, the branch is finished.
- Start a new worktree from the fetched `main` for the new work, and leave
  the old one unedited for its removal.
- A note about a pull request's state is what was true when it was written.
  Ask `gh pr view <number> --json state` before relying on it.
