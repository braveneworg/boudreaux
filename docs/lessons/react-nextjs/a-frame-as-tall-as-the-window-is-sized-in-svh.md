# A frame as tall as the window is sized in `svh`

The message board's frame was `100dvh` less the header, and its panes scroll
inside it. The site's footer sits under the frame, so the page itself is one
footer taller than the window. On a desktop that is a short scroll to the
footer. On an iPhone it was reported on 2026-12-23 (iOS 27.2.1 Safari) as a
bar under the board that jumped: white under the composer, then the board
growing into it, as the reader scrolled.

Two things were at work, each measured on the iOS 26.5 simulator with a
page that printed its own numbers (`svh=714 lvh=754 dvh=714 vh=754`), and
a third was only possible:

- **A page that scrolls folds Safari's toolbar away.** Scrolling a pane does
  not, but a drag that starts on the composer, or a pane at its end, scrolls
  the page. The window grows by 40px, `dvh` follows, and everything sized in
  `dvh` is laid out again under the reader's finger.
- **Safari (iOS 26 and later) shows the page past the window's bottom edge
  under its floating toolbar.** Where the page goes on, that is the page;
  where it has ended, it is the page's own colour, which was the body's
  white.
- **Possible, not seen: `min-h-screen` is `100vh`, and on iOS `vh` is the
  window at its largest.** A body that tall can be taller than what it
  holds, and `main`, which takes the height left over, then grows under the
  board: a strip of the body's colour between the board and the footer. It
  needs the two windows to be further apart than the footer is tall (92px).
  They are 40px apart on iOS 26.5 and 82px on iOS 18.5 (`svh=659 lvh=741`),
  so neither shows it, and the second by 10px.

## The first fix took the footer away

PR #1008 made the page exactly as tall as the window below `md`: the body
`min-h-dvh`, the site footer not shown, the body the tan of the composer.
With nothing to scroll the toolbar stayed and the frame kept its height. It
also removed the copyright line and the legal links from `/community` on a
phone. The PR said so and was opened as a draft over it; the owner merged
it, saw it on a phone, and asked for the footer back the same day.

## The fix that keeps the footer

- The frame is `100svh` less the header, at every width. `svh` is the
  window with the toolbar showing and does not change when the toolbar
  folds, so the frame keeps its height and the footer takes the room.
- Below `md`, on the page the board marks with `data-board-page`, the body
  is `min-h-svh`, which is never more than the header, the frame and the
  footer together, so `main` cannot grow. This is a guard: no device
  measured needed it.
- There the body is also the footer's background colour (`zinc-950`, under
  the footer's sparse texture), so what Safari shows past the end of the
  page is the colour of what the page ends with. The two are written
  separately; `community-board-phone-window.spec.ts` fails if they part.

It does not reach a phone held sideways. Most iPhones are 768px or wider
that way, which is the two-column layout: the frame is `svh` there too and
keeps its height, but the body stays `min-h-screen` and white.

Rules:

- Size a frame that fills the window in `svh`, not `dvh`, whenever the page
  around it can scroll. `dvh` is for a box that should follow the toolbar,
  and a box that does is laid out again while the reader scrolls.
- Do not remove a part of the site to make a layout problem go away. A page
  that scrolls is not the fault; what resized while it scrolled was. Find
  the thing that moves and stop that.
- A change that takes something away from every reader of a page is asked
  about before it is built, not disclosed in the PR after.
- Know which window each unit in a column means. On iOS `100vh` is
  `100lvh`; a `min-h-screen` ancestor over an `svh` child is taller than
  the child by the toolbar's fold, and whatever takes the height left over
  grows by that much unless something else already fills it.
- The colour past the end of the page is the body's (or the root's)
  background. Choose it for what the page ends with.
- Playwright's browsers have one window height (`vh`, `svh`, `lvh` and `dvh`
  are equal), so no spec there can see the toolbar fold. A spec can pin
  what surrounds it: where the board ends, what is under it, and the page's
  height against the window's (`community-board-phone-window.spec.ts`).
- To see the real numbers, boot a simulator (`xcrun simctl boot`), serve a
  page that prints `innerHeight` and the height of four hidden boxes of
  `100svh`, `100lvh`, `100dvh` and `100vh`, open it with
  `xcrun simctl openurl` and read `xcrun simctl io <id> screenshot`. A
  scroll made by script does not fold the toolbar; only a finger does, and
  `simctl` has none. To see the end of a page there, open it with a text
  fragment (`#:~:text=All%20rights%20reserved`), which Safari scrolls to.
