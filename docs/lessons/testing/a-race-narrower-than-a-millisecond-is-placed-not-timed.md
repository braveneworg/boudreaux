# A race narrower than a millisecond is placed, not timed

**What happened (2026-12-24).** The contract spec for "a draft is posted or
discarded, never both" was first written as a timed race: 36 rounds, the
moderator's write started from 6 ms before the member's post to 6 ms after.
With the lock removed it failed three runs out of three, so it was recorded
as proved. The spec was then changed to read the viewer inside the race, as
the action does, and was not proved again. Two things had gone wrong, and
the spec was green through both:

- The viewer was read without a username, so every post was refused before
  it reached the database. Every round ended the same way, and the spec's
  outcome reader accepted that way.
- With the username fixed, the lock removed and 170 rounds at every offset
  from -8 to 8 ms, one round failed. The two requests write the same member
  row first, which serialises them, so the unlocked window is one round trip
  wide: between the discard's read and its delete. A timer that steps in
  whole milliseconds steps over it.

**The rule.** A race spec is proved again after every change to it, not only
when it is written. When the unlocked window is narrower than the timer can
aim at, do not time the two requests: put one inside the other at the lock.

**How to apply.**

- Run the second request to its end at the one point the lock guards, and
  then let the first go on. Between two database calls, stand in for the
  model call once (`vi.spyOn(dataModel('<model>'), '<call>')`) and make the
  real call after the second request; where a boundary that is already stood
  in for sits at that point (the file store's `publish`), use it.
- Without the lock such a case fails on every run. Keep it only if it does.
- Give each end state a case where the requests come one after the other,
  so the code that reads the outcome is shown to tell them apart.
- A request that is one half of a race is checked to do what it is there
  for: assert that the post stored a message in the case where it should.

See `src/lib/services/board-attachment-draft-discard.contract.spec.ts`, and
[a race spec is proved by removing the lock](a-race-spec-is-proved-by-removing-the-lock.md).
