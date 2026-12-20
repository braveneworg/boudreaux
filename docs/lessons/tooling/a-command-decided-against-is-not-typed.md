# A command decided against is not typed

While setting up a red run, `git stash push … || echo "(not using
stash)"` went into a script after deciding not to stash at all. The
`echo` only printed; the stash ran and put a file of the worktree on the
stack every session and worktree shares (2026-12-20). It held only that
file, under a unique tag, so it was applied back by SHA and that one
entry dropped.

Rules:

- When a step is ruled out, leave it out of the command. A message after
  it does not undo it.
- To set a file aside for a red run, copy it to the scratchpad and copy
  it back; never stash for it.
- If a stash does get made, restore it with `git stash apply <sha>` and
  drop it by its tag, never with `pop` or by position alone.
