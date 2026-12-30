# The board opens a topic nobody named

On 2026-12-29 a spec that measures a topic's strip in the topic list was
changed to say, in each test, whether the measured strip is the open
topic's card. Its phone cases opened `/community` and expected no strip to
be the card, on the belief that the address names no topic, so none is
open. One of three failed: the strip it measured was the card.

The address names no topic, and the board opens one all the same: the first
of the list the server answered with (`boardShownTopicId` in
`src/lib/board/board-paths.ts`, `defaultTopicId` in
`src/lib/board/board-page-data.ts`). Where one column fits, the list is
what shows, and that topic's strip in it is drawn as the open card. Which
topic is first depends on every row in the database, another spec's rows
included.

The earlier form of the spec had the same hole and passed: it never said
which strip was the card, so on a phone it measured whichever the board
chose.

Rules:

- A spec that depends on which topic is open names it in the address:
  `boardTopicPath(topicId)`. `/community` alone opens a topic the spec does
  not choose.
- Where one column fits, a named topic shows the topic and hides the list.
  To read the list with a named topic open, add `&list=first` to the
  address, as a pressed topic tag does.
- Assert the state the test's title names. The open topic's title link
  carries `aria-current="true"`; expect one in the strip, or none.
