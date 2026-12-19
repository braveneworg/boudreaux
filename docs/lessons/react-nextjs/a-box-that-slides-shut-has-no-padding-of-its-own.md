# A box that slides shut has no padding of its own

The board's threads slide open and shut (2026-12-19) with Radix
`Collapsible` and the `animate-collapsible-down` / `-up` keyframes, which
run the box's `height` between `0` and the height Radix measured. Four
things went wrong on the way, three caught while writing and one by review.

## Padding and negative margins on the sliding box make it jump

The sliding box is `overflow-hidden`, and that cut 4px off the reply field's
focus outline, which is drawn outside the field. The first fix put the room
on the box itself: `-mr-1.5 -mb-1.5 pr-1.5 pb-1.5`.

- Under `box-sizing: border-box` a box with `height: 0` is still as tall as
  its padding. It would have started and ended its slide 6px tall.
- A negative margin applies the instant the box stops being `hidden`. The
  page under it would have jumped up 6px and then slid down.

The room went on a child of the box instead (`<div class="pr-1.5 pb-1.5">`),
and the box keeps only `overflow-hidden` and the animation.

## The box is measured when it opens

Radix reads the content's height once, as the box opens, and the keyframe
slides to that number. Content that arrives during the slide (here, the
replies) makes the box jump to its new height when the animation ends. The
message now reads its replies first and opens the thread once they are in
hand; its button is `aria-busy` meanwhile.

## "Open" read off the query shut the thread on a retry

The first version opened the thread while `isAsked && !isPending`. A
TanStack query that has no data goes back to `pending` when it is fetched
again (`fetchState` in query-core), so pressing "Try again" on a thread
whose replies had failed slid the thread shut and, on the answer, open
again. The unit spec mocked the hook with one fixed answer and could not
see it; a reviewer read the library.

Open is now a stage the message keeps (`shut`, `waiting`, `open`): the read
settling moves `waiting` to `open`, and only the reader's press leaves
`open`. While an open thread's replies are asked for again, the thread says
so in their place.

## A status line per row is found by every other status query

An empty `role="status"` kept in each message, ready to say "Loading
replies", broke `getByRole('status')` in the message list's spec, and would
have put one empty live region per message in the accessibility tree. The
board's status lines are in the page only while they say something.

## Rules

- Give a sliding box no padding, border or margin. Put spacing on a child.
- Anything drawn outside its own box (a focus outline, a ring, a shadow) is
  clipped by the sliding box for as long as the box is open, not only while
  it moves. Leave room for it inside, and measure it:
  `community-board-thread-slide.spec.ts` compares the two boxes.
- Open a sliding box only when what it holds has its final height.
- Whether a box is open is state, changed by what the reader does. Never
  derive it from a query's `isPending`: that is true again on a refetch
  with no data.
- A spec that mocks a query hook proves what the component does with the
  answers the spec made up. Prove a path through the real library once, in
  Playwright, by answering the request itself (`route.fulfill` a 404, which
  is not retried, then hold the next request).
- Use `motion-safe:` on the animation classes. With no animation Radix
  shows and hides the content at once, which is the reduced-motion
  behaviour wanted.
- A slide is the browser's, and the unit DOM has no animations. Prove it in
  Playwright by pausing the running animation and setting its
  `currentTime`, so the measures do not depend on the clock.
- A slide that pushes the page below it down changes layout on every frame.
  The compositor alone cannot run it; only `transform` and `opacity` stay
  off the main thread. Do not describe a height slide as GPU-only, nor as
  free of script: the message list's `ResizeObserver` runs on each frame.

## Known limit: a slide reversed in flight jumps

A keyframe animation starts at its `from`. A thread shut while it is still
sliding open snaps to its full height and slides up from there; one opened
again while sliding shut snaps to nothing first. The window is the slide's
200ms. A `grid-template-rows: 0fr` to `1fr` transition would turn round
from where it is, but Radix `Presence` waits on animations, not
transitions, so the shut thread would stay mounted or need unmounting by
hand. Left as it is; revisit if the owner asks.
