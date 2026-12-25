# A pending flag around a Server Action is cleared in `finally`

A Server Action called from a client component is a network request. When
the request never arrives (offline, a dropped connection, a deploy that
replaced the action's id), the call rejects. It does not resolve to the
action's own `{ success: false }`: that shape is only what the action
answers once it has run.

## What failed

The admin's board moderators page (ADR-0032) disabled its buttons while a
change was on its way:

```ts
setIsWorking(true);
const result = await change();
setIsWorking(false);
```

A rejected `change()` skipped the third line. Every button on the page
stayed disabled until a reload, and the admin was told nothing. The code
review of 2026-12-18 found it by reading; no spec had a case for a call
that rejects, because every mock resolved.

The board's other components did not have the fault. They call the actions
through `useBoardActions`, which catches a rejection and resolves to a
failure. The moderators page sits outside the board's query provider and
called the actions directly.

## The fix

```ts
setIsWorking(true);
try {
  const result = await change();
  // ...
} catch {
  refused(NOT_SENT);
} finally {
  setIsWorking(false);
}
```

The `finally` is what this lesson is about and it still stands. The bare
`catch` in that snippet did not last: it blamed the connection for a page
that was only older than the deploy, and on 2026-12-19 the page's calls
moved to `boardActionCalls`, which never rejects, so the `catch` went.
On 2026-12-24 the flag went too: `useBoardAction` owns it, and clears it
in its own `finally`.

## Rules

- A flag set before an awaited call is cleared in `finally`, never on the
  line after the `await`.
- A component that calls a Server Action directly has a spec case with
  `mockRejectedValueOnce`: it asserts the control is enabled again and that
  the user is told the request did not go through.
- Prefer one wrapper that turns a rejection into the action's failure
  shape over a `try` at every call site. The board's is `useBoardAction`
  (`src/components/board/use-board-action.ts`), since 2026-12-24: every
  control of the board, the moderators page among them, runs its actions
  through it, and takes `busy` from it where it has no flag of its own
  ([a caught Server Action failure may be a stale page](a-caught-server-action-failure-may-be-a-stale-page.md)).
- React Hook Form's `isSubmitting` already ends when the submit handler
  throws or resolves. A form's own submit button can rely on it; other
  buttons that share the pending state cannot.
