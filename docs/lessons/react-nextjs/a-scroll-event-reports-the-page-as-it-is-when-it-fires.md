# A scroll event reports the page as it is when it fires

A scroll event is delivered at the start of the next frame, not when
`scrollTop` is set. Anything that changed the layout in between is already
in the numbers the handler reads. A handler that asks "is the reader still
at the bottom?" on every scroll event can answer no for a scroll the code
itself made a moment earlier.

On 2026-12-18 the message board's list opened at its newest message on a
desktop window and one message short of it on a phone. `useBoardScroll`
scrolled the list to the bottom in a layout effect while the page was
hydrating. In the same frame the composer's editor mounted and the times
filled in, so the list grew by 138px and its pane shrank by 42px. The
browser then delivered the scroll event for the hook's own scroll. The
handler measured 199px between the list and its bottom, more than the 80px
it allows, and marked the reader as having scrolled away. The
`ResizeObserver` callback that would have put them back runs after scroll
events in a frame, and by then it was told not to.

A probe that logged `scrollTop`, `scrollHeight` and `clientHeight` on
every animation frame showed it in three lines: `top=0 h=1564 c=540`, then
`top=1024 h=1702 c=498`, and never 1204. The unit specs passed: under
happy-dom nothing grows unless the spec says so.

Rules:

- Do not read "where the reader is" from a scroll event alone. Remember
  the last `scrollTop` the code saw, and treat only a change from it as the
  reader's own scroll. Upward takes them off the bottom; reaching the bottom
  puts them back; an event with no move changes nothing.
- A frame runs scroll events before `ResizeObserver` callbacks. Code that
  relies on the observer to correct a position must not let a scroll
  handler veto it first.
- A list that is placed from JavaScript needs a spec that grows the page
  between the placement and the scroll event (`fireEvent.scroll` after
  changing the stubbed `scrollHeight`), not only specs where the two
  happen in a still page.
- Look at a scrolling surface in a real browser at a phone width before
  calling it done. Text wraps more there, so hydration changes more
  heights, and the same code that is exact at 1440px is visibly off.
