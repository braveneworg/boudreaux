# A frame as tall as the window needs a page that cannot scroll

The message board's frame is `100dvh` less the header, and its panes scroll
inside it. The site's footer sat under the frame, so the page itself was one
footer taller than the window. On a desktop that is a short scroll to the
footer. On an iPhone it was reported on 2026-12-23 (iOS 27.2.1 Safari) as a
bar under the board that jumped: white under the composer, then the board
growing into it, as the reader scrolled.

Three things were at work, each measured on the iOS 26.5 simulator with a
page that printed its own numbers (`svh=714 lvh=754 dvh=714 vh=754`):

- **A page that scrolls folds Safari's toolbar away.** Scrolling a pane does
  not, but a drag that starts on the composer, or a pane at its end, scrolls
  the page. The window grows by 40px, `dvh` follows, and everything sized in
  `dvh` is laid out again under the reader's finger.
- **`min-h-screen` is `100vh`, and on iOS `vh` is the window at its
  largest.** With the toolbar showing, a body that is `100vh` tall is 40px
  taller than the window, so the page scrolls even with nothing under the
  frame. Hiding the footer alone would not have been enough.
- **Safari (iOS 26 and later) shows the page past the window's bottom edge
  under its floating toolbar.** Where the page goes on, that is the page;
  where it has ended, it is the page's own colour, which was the body's
  white.

The fix is in the root layout, below `md`, for the page the board marks
with `data-board-page`: the body is `min-h-dvh` and the footer is not shown.
The page is then exactly as tall as the window, so there is nothing to
scroll and the toolbar stays. The body is also the tan of the bar under the
board while that bar shows (`data-board-composer-bar`), so what Safari shows
under its toolbar is the colour of what sits above it: tan under the bar,
white under the topic list.

It does not reach a phone held sideways. Most iPhones are 768px or wider
that way, which is the two-column layout with the footer under it.

Rules:

- A frame sized from the window (`dvh`, `svh`, `vh`) on a phone belongs on a
  page that is no taller than the window. Check it with
  `document.documentElement.scrollHeight === innerHeight`, not by eye.
- On a page that must not scroll, never mix `vh` with `dvh`. On iOS `100vh`
  is `100lvh`; a `min-h-screen` ancestor makes the page taller than a
  `100dvh` child.
- The colour past the end of the page is the body's (or the root's)
  background. Choose it for what sits at the bottom edge, in every state of
  the page: a tan page under a white sheet is the same fault as a white page
  under a tan bar.
- Playwright's browsers have one window height (`vh`, `svh`, `lvh` and `dvh`
  are equal), so no spec there can see the toolbar fold. A spec can pin what
  causes it: the page's height against the window's
  (`community-board-phone-window.spec.ts`).
- To see the real numbers, boot a simulator (`xcrun simctl boot`), serve a
  page that prints `innerHeight` and the height of four hidden boxes of
  `100svh`, `100lvh`, `100dvh` and `100vh`, open it with
  `xcrun simctl openurl` and read `xcrun simctl io <id> screenshot`. A
  scroll made by script does not fold the toolbar; only a finger does, and
  `simctl` has none. What a fold would do has to be reasoned from the two
  heights.
