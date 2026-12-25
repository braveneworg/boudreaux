# A sweep that finds nothing is first shown to act

`page.mouse.click(x, y)` presses a point of the window. It does not scroll,
does not wait, and does not care what is there. `locator.boundingBox()`
answers in the same coordinates, and for an element below the fold the
point is outside the window: the press lands on `<html>` or on nothing.

On 2026-12-24 a sweep looked for a race by pressing "Featured artists" from
160 to 200 ms after a pick, 123 times, with `page.mouse.click` on the
trigger's box so that no actionability wait would move the press. It
reported no hit. The trigger sat under the bottom edge of the window, so
every press had landed on `<html>` and the popover had never opened once.
The count was read first; the page's own log, printed for each attempt,
said `pointerdown html` in the lines of the first one.

With the trigger scrolled into view the next sweep found the race in 1 of
138 attempts
([a closed popover hands focus back after it is gone](a-closed-popover-hands-focus-back-after-it-is-gone.md)).

Rules:

- Before a sweep's "0 of N" is read, one attempt is shown to do the thing
  the sweep varies: here, that the press opened the popover. Count those
  beside the hits, and report "0 of N that opened".
- Scroll the target into view before reading a box that `page.mouse` will
  press, and check the point is inside the viewport.
- Print what a raw press landed on (`event.target` of the `pointerdown`)
  for the first attempt, and read it before starting the long run.
