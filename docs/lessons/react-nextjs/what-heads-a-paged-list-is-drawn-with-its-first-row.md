# What heads a paged list is drawn with its first row

The board reads a topic's messages in parts, the newest thirty first, and
reads the part before as its loading line comes into sight
(`useInfiniteScroll`). Since #1061 (2026-12-29) the open topic heads the
list and scrolls away with the messages. It was drawn at the top of the list from
the start, over the loading line, whatever part the list had reached.

On 2027-01-01 the owner reported that scrolling up fast showed the topic
for a moment, and that it then went until the real top. The list's top was
in reach before the earlier part had answered, and the topic sat there.
When the part arrived, the list kept the reader's message in place, which
pushed the topic out of sight again. Show topic went and came back with
it.

The three E2E specs for the topic's place (`community-board-show-topic`,
`-topic-scrolls-away`, `-topic-shown-first`) each seed 16 messages, fewer
than one part has, so the list was whole from the first read and its top
was the real one. The one board spec that seeded more than a part
(`community-board-composer-lift`) is about the composer.

Rules:

- What belongs before the first row of a paged list is drawn once that row
  is read (`hasNextPage` is false), not at the top of whatever is loaded.
  Until then the top of the list is the loading line.
- Keep the box and hide its content (`hidden`) when something watches the
  box: here its ref starts the scroll and sight watchers. A measure of a
  box that is not drawn is four zeros at the top of the page, so the
  watcher asks `hidden` first (`watchBoardTopicInSight`).
- A pane that is off the screen (`display: none`, the messages on a phone
  at the list of topics) measures four zeros for everything. The watcher
  answers there as it did before the box was hidden, or the topic is shown
  over messages nobody sees and has no fade left when the pane comes back.
  The code review found this; no spec had failed.
- The page the server sends has scrolled nothing, so it draws the head
  where it is: hide it after hydration only (`useHydrated`).
- A spec for what is at the top of a paged list seeds more rows than one
  part has, and stops the earlier read (`page.route`) until the reader is
  at the top, so the order does not depend on the server's speed. See
  `e2e/tests/community-board-topic-earlier-messages.spec.ts`.
