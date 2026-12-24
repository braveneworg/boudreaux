# Check a new name against the glossary before it spreads

The board's event stream was first written with three names the project
had already given away. `announceBoardChange` and an `announces` flag sat
beside `markBoardAnnouncementsReadAction`: Announcements are a feature of
the same board. The hook was `useBoardLive` with `BOARD_LIVE_*` constants,
and `CONTEXT.md` defines **live** as a published Video whose go-live moment
has arrived. The server module was a "feed", a word `CONTEXT.md` lists
under _Avoid_ twice. The first was caught while writing, the other two by
review, after the names were in a dozen files (2026-12-19).

Rules:

- Before naming a module, a function, a constant or a file, search
  `CONTEXT.md` for the word, its _Avoid_ lists included, and search the
  directory being worked in for a feature that already owns it.
- One mechanism gets one word for each of its parts and keeps it in every
  layer: here **stream** for the connection, **signal** for the server
  saying so, **change** for what is signalled. Six words for one thing is
  the same smell from the other side.
- A flag reads next to every call it is passed at. `announces: false` on
  the action that marks announcements read was the tell.
- Rename as soon as the clash is seen. The cost grows with every file.

It happened again on 2026-12-24. The module that declares a repository
(ADR-0037) called a repository's functions its "members", in a type, a
parameter and the text of a type error, and the word went into four files
and three commits before the glossary was searched. A **member** is a
person on the board, and `board-member-repository.ts` sits in the same
directory. The repositories' own comments already said "methods".

- A word taken from a brief or a prototype is a new name too. Search the
  glossary and the directory for it before the first file is written, not
  when the docs are.
- Look at what the code beside it already calls the thing. The word in use
  wins over the one in the task's description.

It happened again on 2026-12-24. `boardReadOnScreen` took a `withheld`
option for what a view says when its read is not asked for, and the held
queue passed it: `withheld` two lines from **held message**, which
`CONTEXT.md` defines. Review caught it after eight views used it; it is
`notAsked` now. Searching the directory for a feature that owns the word
would have found the held queue, the view the option was written for.
