# An observer reports a touching edge once, with a ratio of zero

An `IntersectionObserver` counts a target whose edge meets the root's edge
as intersecting, with none of it in view: `isIntersecting: true`,
`intersectionRatio: 0`. With the default threshold it then says nothing
while the rest of the target comes into view, because nothing it watches
has changed. That one report is the only one.

## What failed

`useInfiniteScroll` passed over a report whose ratio was 0 ("the sentinel
is not visible"). The category list of a new topic has an end marker 64px
tall, two options of 32px, laid over its last options
([a one-pixel end marker is not reached by the keys](a-one-pixel-end-marker-is-not-reached-by-the-keys.md)).
cmdk's keys leave 4px under the option they are on (`scroll-py-1`), and the
list has 4px of padding under its last option. With the keys on the tenth
of twelve categories, the marker's top was exactly at the list's bottom
edge. The browser reported it, the hook passed it over, and the eleventh
and twelfth key brought no page more: the list stayed at 12 of 44
categories for anyone who walked it with the arrow keys.

On 2026-12-29 (PR #1063, shard 2, run 52663311658)
`community-board-category.spec.ts` failed on it: 24 categories expected,
12 listed. The failed run's trace held the list's `scrollTop` after each
key (68, 100, 132, 164, in a list 300px tall whose marker starts at 400).
A page with the same boxes and no React showed the browser's two reports
and no third. The spec had passed on its own pull request because its
keys were sent faster than frames
([keys sent faster than frames skip what a hand rests on](../e2e-playwright/keys-sent-faster-than-frames-skip-what-a-hand-rests-on.md)).

## Rules

- A callback of an `IntersectionObserver` goes by `isIntersecting`. It does
  not also ask for a ratio above 0, unless the observer has a threshold
  that makes the browser report again.
- A marker's height that is a whole number of rows puts its edge on a
  row's edge. Expect the keys to stop there.
- Read the numbers before the theory. The first guess here, two reports
  handed over at once, did not reproduce in 100 runs; the `scrollTop`
  values in the trace named the cause in one read.
