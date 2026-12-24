# A sentence about other specs is counted in them

On 2026-12-24 the release repository was declared through `repository()`
(ADR-0037). `repository-errors.contract.spec.ts` had one `describe` for a
repository that wraps each query itself, which was the release repository,
and one for a declared repository. With all three of its repositories
declared, its header comment was rewritten, and ended: "A repository not
yet declared wraps each query itself, and its own contract spec holds its
codes."

The second half was written from one file,
`release-digital-format-repository.contract.spec.ts`, which does assert
codes. Of the 31 repositories not yet declared at that commit, 9 had no
contract spec of their name and 10 had one that names no code. Twelve did
what the sentence said. Both reviewers of the branch found it.

They found the titles too. The two `describe` blocks still read "a
repository's failure" and "a declared repository's failure", which told
apart a difference the commit had removed.

`docs/lessons/mongo/a-rule-that-arrives-in-stages-is-stated-as-it-stands.md`
already says to search for the exception before writing "every". This
sentence held no "every"; "a repository not yet declared" says the same.

Rules:

- A sentence whose subject is "a" thing of some kind is a claim about each
  of them. Count before writing it: list the things, and look in each for
  what the sentence says it has.
- Where the count is not worth making, say only what the file in hand
  does: "no repository that still wraps its own queries is called here".
- When a change removes a difference, read the `describe` and `it` titles
  that named it, as well as the comments.
