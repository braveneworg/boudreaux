# ADR-0037: A repository translates its failures at its edge

- **Status**: Accepted. The owner chose the design on 2026-12-24, for card 8
  of the architecture review of 2026-12-23. It takes effect one group of
  repositories at a time. Four are declared: the artist and producer
  repositories (the first stage), and the release and purchase repositories,
  taken from the third stage ahead of the second.
- **Date**: 2026-12-24

## Context

A repository's failure leaves as a `DataError`
([ADR-0001](0001-service-failures-carry-a-data-error-code.md)). Since the
move to Mongoose ([ADR-0036](0036-mongoose-replaces-prisma.md)) that held
only while every method remembered to wrap its work in `runQuery`, and to
leave the wrap off inside a transaction, where a translated error hides the
label the transaction's retry reads. On 2026-12-24 that was 235 `runQuery`
calls in 45 files and 42 `runTransaction` calls in 25.

Five methods had got it wrong. Four artist reads had missed the wrap, so
an outage reached their callers as `UNKNOWN`, and a producer write rethrew
its create's failure as a plain `Error`. #1013 mended the five by hand.
Nothing fails when the next method forgets: a rule each author has to
remember is not a module.

## Decision

**A repository is declared through one small module, `repository({...})`
(`src/lib/repositories/_internal/repository.ts`), which translates every
method. Nothing below it translates.**

- **The edge is the seam.** `repository()` takes a repository's methods and
  returns them under the same names and types, read-only in those types
  (the object is not frozen). Whatever a method
  throws leaves through `toDataError`; a `DataError` leaves as it is. The
  interface is one call, and the rule is its implementation.
- **Two mistakes fail the type check:** a method that takes a Mongoose
  session, required or optional, and a method that is not async. A method's
  transaction starts and ends inside it, so nothing translated runs inside
  one.
- **A module only declared repositories reach wraps no query.** A `catch`
  there receives the driver's error, and one that reads a failure's code
  reads it through `toDataError(error)`.
- **`transactionAsyncLocalStorage` stays off,** and sessions stay passed by
  hand. With it on, a call written to run outside a transaction would join
  one silently.
- **A scan holds it.** `src/lib/repositories/repository-seam.spec.ts` says
  which files are repositories. It fails on one that is neither declared nor
  in its `NOT_YET_DECLARED` list, on a declared one that exports any other
  value, on a listed one that is declared or gone, on a `runQuery` in a
  module only declared repositories reach, and on code outside the
  repositories that imports a module which touches the database.
- **Five stages.** (1) The artist and producer repositories. (2) The
  board's. (3) Releases, downloads and purchases. (4) The rest. (5) The five
  built with `new`: download events, digital formats, digital format files,
  download quota and visitor identity. Then `runTransaction` becomes plain
  `dataConnection().transaction(work)`, and `runQuery` and the list are
  deleted. Until a repository moves it keeps its wraps, and so does a module
  it shares with a declared one. The release and purchase repositories, of
  the third stage, were declared ahead of the second. Which repositories are
  still to move is the scan's `NOT_YET_DECLARED` list.

## Considered options

The designs keep the letters they were proposed under.

- **(A) Models handed out already translating,** with a hidden per-request
  flag switched off inside a transaction. Rejected: a lost flag silently
  stops the retry of a write conflict, and the repo avoids ambient state.
- **(B) A script that follows every entry point through the call graph.**
  Rejected: the rule stays in each author's head, and nothing is deleted.
- **(D) A scope object passed to every helper,** so that "inside a
  transaction" is a type. Rejected: about 200 files for a mistake seen five
  times.

## Consequences

- Depth: a new method is translated without its author doing anything.
  Locality: how an error is translated changes in one module. Leverage:
  every method of every declared repository.
- A repository is an object, not a class of static methods. Callers and
  their specs do not change: the names and the types are the same.
- A method cannot join its caller's transaction. Work that must share one
  is one method, with helpers behind the edge that take the session.
- Until the last stage an error may be translated twice, by `runTransaction`
  or a shared module and then by the edge. The second pass returns the same
  error.
