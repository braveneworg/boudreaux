# A caught `DataError` can fail `instanceof DataError`

**What happened (2026-11-14).** The repository that stores a view wrote

```ts
try {
  await createViewEvent(data);
  return true;
} catch (error) {
  if (error instanceof DataError && error.code === 'DUPLICATE') return false;
  throw error;
}
```

A duplicate key is the normal case there: it is a viewer's second opening of
a submission on one day. The unit spec passed, and so did the contract spec
on Docker Mongo, which wrote the same key twice and got `false`. On the dev
server the route answered `500` to every repeat view.

The error the route caught was printed from the E2E run: `name: 'DataError'`,
`constructor.name: 'DataError'`, `code: 'DUPLICATE'`. It was a data error in
every field, and `instanceof DataError` was false.

**Why, as far as it was established.** The database client of the time was
kept on `globalThis` outside production, so it was built once, by the first
route the dev server compiled, and it raised `DataError` from that route's
copy of `errors.ts`. A repository compiled into another route holds another
copy of the class. Today no shared client raises one, but a module the dev
server compiles into two routes is still two modules.

The production build does not do this. Built with the `instanceof` check
put back, the same E2E case passed there: a repeat view answered `204`. So
this is the dev server's behaviour, which is where every local E2E run and
every hand check happens.

Vitest loads every module once, so no unit or contract spec can see it.

**The rule.** A catch that decides something on a data error's code asks
`isDataErrorWithCode(error, code)` (`src/lib/types/domain/errors.ts`), which
reads the name and the code. It does not use `instanceof`.

**How to apply.**

- When a duplicate, a missing row or a conflict is an expected outcome and
  not a failure, the code that says so must be run on the dev server through
  the route that reaches it, twice, before it is called done. An E2E case
  that repeats the request is the proof.
- Give the repository's unit spec a case that rejects with a look-alike:
  `Object.assign(new Error('…'), { name: 'DataError', code: 'DUPLICATE' })`.
  It fails on an `instanceof` check and passes on the guard.
  A repository on Mongoose needs no such case for its own writes: its edge
  (`repository()`, ADR-0037), or `runQuery` in one not yet declared, makes
  the error in the repository's own module graph, and no shared client
  raises one. Its callers still need it.
- Behind a declared repository's edge a query is not wrapped, so a catch
  around one holds the driver's error, and the guard answers false for it.
  A catch around `runTransaction`, or around a module shared with a
  repository not yet declared, still holds a `DataError`. Read the code
  through `toDataError(error).code`, which answers for both, as
  `ProducerRepository.findOrCreateByName` and
  `SiteSettingsRepository.claimValue` do.
- A `500` whose logged error is the very one the code claims to handle is
  this, before it is anything else. Print the error's `name`, its
  `constructor.name` and its `code` from the failing request.
- Twenty-three other places still test `instanceof DataError`, most of them
  to act on a code: the Stripe webhook's duplicate purchase, the signup and
  username actions, the artist and user services. None was probed. On the dev server, where the check misses, the
  code takes its generic failure path instead of the one written for that
  code; the production build is not affected.
