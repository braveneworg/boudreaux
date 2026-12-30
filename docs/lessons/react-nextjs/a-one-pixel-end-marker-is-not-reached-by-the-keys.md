# A one-pixel end marker is not reached by the keys

The category list of a new topic adds a page when a marker after its last
option comes into view (`useInfiniteScroll`). On 2026-12-29 the marker was
one pixel high, below the last group's padding. A wheel scrolls to the
very end and shows it. cmdk's keys scroll only until the option they are
on is in view, which leaves the padding and the marker under the edge:
the End key brought the second and third pages and then stopped, with 36
of the 44 categories listed. An E2E spec for the keys showed it, written
after the one for the wheel had passed.

Rules:

- The end marker of a list that the keys walk is as tall as an option or
  two and is laid over the last of them (`-mt-16 h-16`, with
  `pointer-events-none`), so it is in view when the last option is.
- A list that grows as it is scrolled gets an E2E case for the keys as
  well as for the wheel. They reach its end by different means.
- A marker laid over whole rows has its edge on a row's edge, which the
  keys rest on. The hook that watches it must take that report
  ([an observer reports a touching edge once, with a ratio of zero](an-observer-reports-a-touching-edge-once-with-ratio-zero.md)).
