# Keys sent faster than frames skip what a hand rests on

`page.keyboard.press` in a loop sends a key every few milliseconds. A
browser draws, and reads where things are (`IntersectionObserver`,
`ResizeObserver`, scroll events), once a frame. A state the page is in
between two keys is seen by the page only if a frame falls there. A hand
rests on every key for many frames, so it shows the page each of them.

On 2026-12-29 the category list's keyboard case pressed ArrowDown eleven
times and expected a second page of categories. With the keys on the
tenth category the list's end marker only touched the edge of what
showed, which the page handled wrongly
([an observer reports a touching edge once, with a ratio of zero](../react-nextjs/an-observer-reports-a-touching-edge-once-with-ratio-zero.md)).
On the spec's own pull request no frame fell on the tenth category and
the case passed. On PR #1063 two keys were 60ms apart, a frame fell
there, and it failed. The fault was the page's and every keyboard user
met it; the spec met it by chance.

Rules:

- A case that walks a list with the keys waits for a drawn frame after
  each key (two `requestAnimationFrame` in `page.evaluate`, as
  `waitForDrawnFrame` in `community-board-category.spec.ts`), so every state a
  hand would rest on is shown to the page.
- A case that fails once in CI on a count, with the keys where they
  should be, is first run with a frame between its keys. If it then fails
  every time, the page is at fault and not the runner.
