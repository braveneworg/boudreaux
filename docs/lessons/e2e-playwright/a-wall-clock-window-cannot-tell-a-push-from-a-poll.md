# A wall-clock window cannot tell a push from a poll on a shared server

The first end-to-end test of the board's event stream posted a message
right after the reader's poll and gave it five seconds to appear, on the
reasoning that the next poll was ten seconds away. It passed alone and on
the dev server, and failed three runs in three on the production build with
the other board specs beside it (2026-12-19).

Nothing was broken. Every spec shares one server, and the board's signal
goes to every open board: another spec's write told this reader's page to
read, which started the five seconds the page leaves between two reads, and
the posted message was read when they were over, a few hundred milliseconds
past the test's window.

Rules:

- Do not prove "this arrived by the fast path" with a real-time window. On
  a shared server what else is running moves both ends of it, and on a slow
  runner the window is a flake.
- Give the page a clock the test moves (`page.clock.install()` before the
  page opens). Stop it, do the write from the other browser, then move it
  on by less than the poll's interval: the poll cannot have run, whatever
  the real time.
- `page.clock.pauseAt()` needs a time ahead of the page's, and the jump
  runs each due timer once, a poll among them. Count the page's reads still
  on their way (`request`, `requestfinished`, `requestfailed`) and wait for
  none before the write; with the clock stopped the page starts no more.
- A stopped clock also stops the drawing: TanStack Query flushes its
  notifications with `setTimeout(0)`. Step the clock in small pieces inside
  `expect(...).toPass()` while waiting for the element, and keep the sum of
  the steps inside the same bound.
- The slow path needs the same care from the other side. To prove the
  poll, refuse the page its stream
  (`page.route('**/api/board/events', (route) => route.abort())`), or
  another spec's write shows the row first.
- A broadcast feature cannot be isolated from the other specs' writes, so
  in a parallel run their signal can satisfy the test. Pin which action
  signals in a unit spec, and say in the end-to-end spec that it only
  proves that on its own.

See `e2e/tests/community-board-stream.spec.ts` and
`e2e/tests/community-board-polling.spec.ts`.
