# A contract spec proves the constant, not its callers

`creditOrderBy` shipped (2026-10-03, #813) with a Docker-Mongo contract
spec proving the ordering it expresses, and a doc comment saying "every
read of `artistReleases` orders by this". Seven includes did; the artist
page's (`artist-repository.ts` `releaseGraphInclude`) did not, and after
any admin reorder the artist page and the release page named different
album artists. The spec was green throughout: it exercised the constant,
never the reads that were supposed to use it.

A convention each call site must remember is not a module. When a rule is
"every X does Y", give it a seam every X is built from (`orderedCredits(...)`
then, `creditSort` since the move to Mongoose) and a spec that scans for an X built any other way
(`credit-order.spec.ts`). Then prove at least one real read through the
repository on Docker Mongo, not only the fragment in isolation.

The same shape came back on 2026-12-24 with no constant in it. Each view
that hands a read to `boardReadOnScreen` says whether the read asks again
by itself, and the line says "Trying again." on the view's word. The
truth is in the query hook, which the module cannot see, so eight call
sites each had to remember it, with a comment restating the hook's
interval. Review named it. `board-read-asks-again.spec.ts` now scans the
views and their hooks: a view may say `'by itself'` only while its hook
polls, and a view the scan does not know fails it. A word a call site
states about another module is a convention too, and wants the same scan.
