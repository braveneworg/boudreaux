# A glossary word is not borrowed for another sense

[Check a new name against the glossary](check-a-new-name-against-the-glossary.md)
is about names. On 2026-12-24 the same slip was made with an ordinary
word. The run of a board action was written with "held" for an action
that went through: `sayOnceHeld` in the view that decides whose
attachments are held, `const HELD = { success: true }` ten lines above "a
held message's Approve", "it held" in a doc comment, and a spec helper
`held()` for buttons that were disabled. A **held message** is one a
moderator has yet to approve, and every one of those sat within a screen
of it. The code review caught it, after it was in ten files.

## Rules

- Searching the glossary for a new identifier is not enough. Search the
  diff for the glossary's words used as ordinary ones: in a comment, a
  constant, a helper, the name of a test.
- Say the plain thing. An action "went through" or "answered well"; a
  button is "disabled" or "off"; neither is "held".
- An established phrase in the specs is not licence for the adjective.
  "holds every button while…" was already a test name here; `held` as a
  value two lines from a held message was new.

It happened again on 2026-12-29, in the list of categories a new topic is
offered: "the limit held back categories" in a doc comment, "nothing is
held back" in a spec, and a test named "holds back what is past the
limit". The glossary had been searched for the new names (`pick` was
avoided), and the diff had not been searched for its words. The code
review found the three. They now say "past the limit" and "leaves out".
Search the diff, comments and test names included, before the first
commit: `git diff origin/main | grep -inE '^\+.*\b(held|pick)'`.
