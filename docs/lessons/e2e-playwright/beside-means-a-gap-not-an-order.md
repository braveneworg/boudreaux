# "Beside" is a gap, not an order

On 2026-12-23 the phone composer put Send to the right of the button that
attaches, in a two-column grid. The first spec asserted
`send.left >= attach.right` and that the page had not grown wider than the
screen. Both held at 320px while the layout was wrong: the first column was
10px narrower than its button, which ran over the 12px gap and 2px under
Send. The screenshot showed the two buttons touching; the spec was green.

A grid column of `minmax(0, 1fr)` shrinks below what it holds, and a button
that does not wrap then overflows its cell. Nothing scrolls, so a page-width
check sees nothing, and an order check passes until the overlap is larger
than the gap.

Rules:

- When two controls share a line, assert the space between them
  (`next.left - previous.right >= GAP`), not only which comes first.
- Look at the screenshot of the narrowest width before trusting a layout
  spec that has only ever been green.
- A page that is no wider than the screen proves nothing about overlap
  inside it.
