# The call list of one call with one array argument has three brackets

`fn.mock.calls` is a list of calls, and each call is a list of arguments.
When the one argument is itself a list, the expected value has three
levels:

```ts
await attachmentStore.unpublish(KEYS); // KEYS is a string[]

expect(store.unpublish.mock.calls).toEqual([[KEYS]]); // calls > arguments > the list
```

On 2026-12-25, while the board's publish-first brackets were moved into one
module, the expectation was written one level short, as `[KEYS]`, more
than once in a day: in cases that pinned a log line beside a call list, and
later in a case that compared a call list with an address in one `toEqual`.
The cases failed on their first run, on the bracket alone, and the first
reading of the failure looked for a fault in the code under test.

Rules:

- Write a call list from the outside in: the calls, then one call's
  arguments, then the value. `[]` is no call, `[[]]` is one call with no
  argument, `[[KEYS]]` is one call with the list.
- A new case is run before it is trusted, and its first failure is read to
  the end. A diff that shows one bracket and nothing else is the
  expectation's fault, not the code's.
- When a call list sits in a `toEqual` beside other values, give it its own
  line, so its brackets are counted apart from the ones around it.

See [`assert-the-call-list-not-just-called-with.md`](assert-the-call-list-not-just-called-with.md)
for why the call list is asserted at all.
