# A layout measure answers for the page that lays nothing out

The unit specs run on happy-dom, which lays nothing out: every
`getBoundingClientRect()` is four zeros. Code that decides something from a
measurement therefore decides it the same way in every spec that renders
the component, whether or not that spec is about the measurement. Whatever
the function answers for a box of no height at the top of its list is the
default of the whole unit suite.

## What happened

On 2026-12-29 the board's open topic was made to show over its messages
whenever the topic that heads the list is out of sight
(`isBoardTopicInSight`, `board-topic-sight.ts`). The first version asked
"has its bottom edge reached the top of the list?" first. On a page that lays
nothing out the topic's bottom and the list's top are both 0, so every
topic was "gone", and the topic was drawn a second time, over the list, in
every spec that renders the board. Five cases in `board-topic-pane.spec.tsx`
and `board.spec.tsx` failed on "found multiple elements with the role
heading". They were not about the topic's place at all.

The new specs had passed, because they place the topic themselves. Only
running every spec under `src/components/board` and `src/app` showed it.

## The fix

The function asks only "is its top edge in sight?". A box with no height
at the list's top is then in sight, which is also where a browser draws
the topic before anything scrolls, and a case in
`board-topic-sight.spec.ts` names the page that lays nothing out. The
specs that are about the topic's place set it through
`setBoardTopicPaneScene` (`src/test-utils/board-topic-pane-scene.tsx`).

## Rules

- Before writing a function that reads a box, ask what it answers for four
  zeros. Make that answer the state the component is in before anything
  has happened, and give it a test.
- After adding a measurement to a shared component, run every spec that
  renders it, not only the ones written for it. Here that was
  `pnpm exec vitest run src/components/board src/app`.
- A spec about the measurement states the boxes itself, in `beforeEach`,
  so every shuffled order gets the same ones
  ([persistent mock implementations](persistent-mock-implementations-poison-shuffled-tests.md)).
