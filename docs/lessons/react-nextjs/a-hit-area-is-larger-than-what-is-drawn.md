# A hit area larger than what is drawn takes its neighbours' presses

The board's scrollbar is a 3px bar with a 40px area that can be held, drawn
as a pseudo-element of the thumb. While the bar shows, that area lies over
whatever is beside it.

On 2026-12-26 it was 40px for every pointer. The messages have 20px of empty
margin at their right and then a button. After any scroll the bar showed for
0.9 seconds, and a click on "Kick" went to the bar.
`community-board-moderation.spec.ts` caught it: Playwright scrolls to an
element before it clicks, so the bar was there each time, and the click
waited two minutes for it to go.

Rules:

- Before enlarging a hit area, find what is beside it and how far away.
- Give the large area to the pointer that needs it (`pointer-coarse:`), and
  keep a mouse's inside the empty margin.
- A Playwright log that says another element "intercepts pointer events" is a
  person's click going to the wrong place. Read which element before touching
  the spec.
