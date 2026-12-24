# A rule that arrives in stages is stated as it stands

ADR-0037 moves the translation of database errors to the repository's edge
in five stages. On 2026-12-24 the first stage's comments and docs said
"nothing below the edge translates" in five places: the edge's module
comment, the artist repository's, the seam scan's header,
`src/lib/AGENTS.md` and a lesson. That is the rule after the last stage. At
that commit `runTransaction` still wrapped itself in `runQuery`, and so did
the shared job writes, and both sit behind what the stage declared. The
lesson went further and told a reader that a catch behind an edge holds the
driver's error; a catch around `runTransaction` held a `DataError`.

The ADR itself had it right, in its stages and its consequences. The
review found the other five. The same review found the ADR saying #1013
had wrapped five methods: it wrapped four reads, and gave the fifth, a
write, a rethrow.

Rules:

- A comment says what is true at its own commit. When a rule is on its way
  in, say which modules it holds for today and what still differs, and name
  the stage that removes the difference.
- Before writing "nothing" or "every", search for the exception: here,
  `git grep -n runQuery` in the modules the two repositories reach.
- A sentence that tells a reader what a `catch` receives is checked against
  each thing the `try` can call, not against the rule.
- A count of what an earlier change did is read from that change's diff,
  as a count in a commit message is
  (`docs/lessons/git-workflow/a-number-in-a-commit-message-is-counted-from-the-diff.md`).
