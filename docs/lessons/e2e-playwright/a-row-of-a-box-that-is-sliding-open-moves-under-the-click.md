# A row of a box that is sliding open moves under the click

A box that slides open grows, and hides the rows it has not reached. A
click on a hidden row first scrolls the rows inside the box until that
row shows. As the box goes on growing the browser undoes the scroll,
because there is less left to scroll, and the row moves back down to its
own place. Until the rows under it fit in the box the scrolled row stays
where it is, so Playwright, which waits for an element to be in the same
place on two frames in a row before it clicks, finds it "stable"
mid-slide. The click then goes to where the row was, and lands on
another row or on none. Playwright reports the click as done.

On 2026-12-30 `community-board-archive.spec.ts` failed on PR #1064 in
CI: the Archive row of the moderator's menu was clicked about 100ms
after the menu was opened, and the page never left the board. The trace
had the click at y = 209; the row came to rest at y = 302. The menu has
slid open since PR #1061, and `openBoardModeratorMenu` returned as soon
as the menu was visible. The case passed 95 times in a row on a local
production build. It failed every time once the slide was stopped a
quarter of the way, the row's place read, the slide moved on, and the
click sent to the place read.

Rules:

- A helper that opens something that slides returns once it has slid
  open (`openBoardModeratorMenu` waits until
  `boardModeratorMenuSlides` is empty). A caller that wants the slide
  itself presses the button and does not use the helper.
- A click that is reported done and changes nothing: compare the point
  in the trace's `input` entry with where the element is in the last
  screenshot. If they differ, the element moved.
- A race the clock will not reproduce is reproduced by hand: stop the
  animation (`getAnimations()`, `pause()`, `currentTime`), and do the
  steps in the order CI did them.
