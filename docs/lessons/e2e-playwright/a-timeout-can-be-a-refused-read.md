# A timeout can be a refused read

A page that waits for a refetch shows nothing when the route answers 429: the
query keeps its old rows and tries again later. A script sees a locator that
times out, and it looks like a slow page or a slow machine.

## What failed

The board bot's trial of 10,000 threads left 28 messages undecided, each time
with `Timeout 20000ms exceeded`. All 28 were in one topic. Every board action reads each loaded page of the topic
again, so in a topic scrolled back to its first message one decision cost about
fourteen reads. Twenty decisions in a row passed the 300 reads a minute that
`boardReadLimiter` allows an address, and the page stood still until the minute
turned.

What found it was a count of the answers by status and path
(`page.on('requestfinished')`), after two guesses about scrolling and the
height of the window had been measured and ruled out.

## Rules

- When a step times out only after many like it have passed, count the
  responses by status before you make it wait longer.
- Failures that share a page, a topic or a user are one cause and not a slow
  machine. Group them before you explain them.
- A script that acts as one user is paced by what its pages read, not only by
  what it writes. `scripts/board-bot/run/pace.ts` counts both.
