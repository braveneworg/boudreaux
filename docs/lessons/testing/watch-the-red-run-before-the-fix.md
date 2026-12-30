# Watch the red run before the fix

Writing a spec and its implementation in the same batch of edits skips the
one observation TDD is for: that the spec fails without the change. On
2026-10-06 the unmount guard for `usePrimedAudioHandoff` was written as
"spec case + `useEffect` cleanup" in one turn; the first run was green, and
nothing had shown that the two new cases could fail. They might have passed
against the old hook (a `pause` spy that another case had already tripped,
a `paused` flag happy-dom never flips) and the guard would have shipped
unproven. Checking out the previous file and re-running showed the red:
`stops an unclaimed primed element when the owner unmounts` failed with
`expected "pause" to be called at least once`.

Rules:

- One edit, one run: write the spec, run it, read the failure, then write
  the implementation and run again. Never put the spec and the code in the
  same batch of edits, however obvious the fix.
- The failure must be the assertion, not an import error. A spec that
  fails because the module does not exist proves only that the file is
  missing; keep going until the real assertion is the thing that fails.
- If a green run arrives without a red one, reproduce the red after the
  fact (`git checkout HEAD -- <file>`, run, restore) before committing. A
  test that has never failed is a test whose ability to fail is unknown
  (see `fake-timers-never-reach-lru-cache.md`).
- Restore after that check by undoing the one edit that made it red, not
  with `git checkout HEAD -- <file>`. On 2026-12-23 the red check for
  `community-board-send-label.spec.ts` put the old paddings back in
  `board-editor.tsx` with `sed` and restored the file with a checkout,
  which also threw away a comment edit in that file that was not committed
  yet. Commit, or check `git status` for the file, before a red check
  touches it.
- Under Vitest a name imported before it exists is `undefined`, not an
  import error, and a case that compares with it can pass. On 2026-12-24
  three cases of `vitest.config.spec.ts` were written before the constant
  they import, `UNIT_DATABASE_URL`, and two were green in the first red
  run: `process.env.DATABASE_URL === undefined` is true where the variable
  is unset, and a list of `[name, undefined]` pairs equals the same list.
  Add the name without the behaviour, and watch each case fail on its own
  assertion before making any of them pass.
- A browser spec for one branch of a fix can pass by another branch. On
  2026-12-29 `community-board-topic-shown-first.spec.ts` gained a case for
  a topic shown again when its reader opens it again from the list of
  topics. It was written after the code and was green at once. Run with
  the reset taken out it was green too: "Back to topics" leads to an
  address that names no topic, the pane shows the default topic there, and
  the wish was reset because the topic had changed. The case was rewritten
  to go to the list by a tag pressed in the topic, which keeps the topic
  in the address, and then failed without the reset. Take the one line out
  and watch the new case fail before trusting it.
