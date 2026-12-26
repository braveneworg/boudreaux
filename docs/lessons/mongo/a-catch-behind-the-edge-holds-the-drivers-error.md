# A catch behind the edge holds the driver's error

This replaces two sentences of
[A caught `DataError` can fail `instanceof DataError`](a-data-error-is-told-by-its-name.md),
under "How to apply". The rest of that lesson stands.

Those sentences were written while ADR-0037 was arriving in stages. One
says that a repository's edge, "or `runQuery` in one not yet declared",
makes the error. The other says that a catch around `runTransaction`, or
around a module shared with a repository not yet declared, still holds a
`DataError`. On 2026-12-25 the last stage landed: every repository is
declared, `runQuery` is deleted, and `runTransaction` is
`dataConnection().transaction(work)` and translates nothing. The quoted
clause of the first has nothing left to name; the rest of that sentence
holds. The second is false.

What is true now:

- Behind a repository's edge (`repository()`) no query and no transaction
  is wrapped. The edge makes the `DataError`, but for the two catches named
  below, which call `toDataError` themselves to act on a code.
- A catch behind the edge holds what was thrown: the driver's error,
  Mongoose's, or a `DataError` that the code inside built and threw
  itself. That is so around a query, around a helper, and around
  `runTransaction`.
- `isDataErrorWithCode` answers false for the driver's error. A catch
  behind the edge that reads a code reads it through
  `toDataError(error).code`, which answers for all three, as
  `ProducerRepository.findOrCreateByName` and
  `SiteSettingsRepository.claimValue` do.
- A catch above a repository, in a service, a route or an action, still
  holds a `DataError`, and still asks `isDataErrorWithCode`.

A spec is a caller too. Three cases called `runTransaction` directly and
expected a `DataError`, and a fourth called `deleteRecord`. With nothing
translating below the edge, the three receive a `MongoServerError`, a
`CastError` and a `DocumentNotFoundError`, and the fourth a
`DocumentNotFoundError`.

Rules for a spec:

- A spec of a function behind the edge asserts what the database or
  Mongoose throws, by its `name`.
- A spec that wants a `DataError` code calls through a declared
  repository, or hands what it caught to `toDataError` itself.
- To prove that a method's failure is translated, take the translation out
  of the edge and watch the case fail.
