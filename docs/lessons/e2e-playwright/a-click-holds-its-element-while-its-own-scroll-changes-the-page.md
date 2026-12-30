# A click holds its element while its own scroll changes the page

`locator.click()` finds its element once, scrolls it into view, checks
that it is what a pointer would hit, and tries again with the same
element until that is so. It looks for the element again only when the
one it holds has left the page. A page that answers that scroll by
drawing something over the element, and leaving the element where it
was, is clicked at for the whole of the test's timeout.

On 2026-12-29 `community-board-description.spec.ts` failed on PR #1064
in CI: Approve, under the fold of a topic's description, was never
clicked, and the log named parts of the "Topic" dialog as what took the
pointer. The list had opened at its top with the topic in sight. The
click's scroll took the topic's top out of sight, and it is not a scroll
the page hears a reader make (`watchReaderScroll`), so the topic was
drawn over the list and the one in the list, Approve with it, was made
`inert` behind it. The click went on holding that button. The same
commit had passed locally and in CI one run earlier: there the pointer
was checked before React had drawn the topic over the list.

It was reproduced every time by holding the button
(`locator.elementHandle()`), scrolling it into view, waiting half a
second and then clicking.

Rules:

- A step that reaches under the fold of an open topic scrolls as a reader
  does first (`scrollBoardMessagesAsReader` in
  `e2e/helpers/board-topic-pane.ts`), so the topic is not drawn over what
  it reaches for. The page hears no scroll in a list that all fits, so
  the helper waits for more than fits before it turns the wheel.
- A click that times out with "intercepts pointer events" from something
  that was not there before the click: the click's own scroll put it
  there. Read the trace for what scrolled, and hold the element by hand
  to make the order CI met happen every time.
- A case that passes on one run and fails on the next with the same code
  is a race with the page. It is run in CI's order before anything is
  changed, and never run again in the hope that it passes.
