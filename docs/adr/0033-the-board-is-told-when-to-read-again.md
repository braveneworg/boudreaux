# ADR-0033: The board is told when to read again

- **Status**: Proposed. The owner asked on 2026-12-19 for the board to
  update "automatically as messages come in via websockets or some
  mechanism or library that fits". Server-Sent Events in place of the
  WebSockets named there, the pacing and the nginx limits are this
  record's choices; merging the change that carries it accepts them.
- **Date**: 2026-12-19

## Context

The message board keeps itself current by polling
([ADR-0032](0032-the-community-is-a-message-board-that-polls.md)): an open
topic asks for its messages every ten seconds and for the topic lists every
thirty. A reader therefore saw someone else's message up to ten seconds
late. The owner asked for messages to show as they come in.

Three facts shaped the answer. The site runs as one Node process, in one
container behind nginx. It has had no realtime service since the live chat
was removed. And what a reader may see on the board differs by reader: a
message with a link is held for its author and the moderators, and a
removed member's messages are hidden from everyone else.

## Decision

**The server tells every open board that the board has changed. Each board
then reads again for itself, by the routes it already polls. The polling
stays underneath.**

- **One event stream per board in front.** `GET /api/board/events` answers
  with Server-Sent Events from a route handler, and the board's root
  component holds it open with the browser's `EventSource` while its tab is
  visible, as the polling runs. Guests may open it, since they may read the
  board; a banned account is answered as not found, like the board's other
  reads. Nothing was added to `package.json`.
- **An event says that something changed, never what.** It carries no
  topic, message or author. The page then asks for what it shows, and those
  routes decide what this reader may see, as they did before. The rules for
  held and hidden messages stay in one place, and the stream has nothing
  private to leak.
- **A write signals when it adds or takes away what readers see.** Starting
  a topic, posting a message, approving or removing one, and removing or
  letting back a member signal. A vote, a moderator's role and a reader's
  own marker do not; they arrive on the next poll. Every board action
  already runs through one wrapper, and each now states there whether it
  signals, so a new action cannot forget to choose.
- **A signal reaches the streams this process holds.** The listeners are
  kept on the process, not in a module: the server builds the route and the
  actions apart, and a set kept in the module gave each its own copy and
  delivered nothing, on the dev server and on a production build alike.
- **Reads are paced in the browser.** Every board hears a change in the same
  instant, so each waits a random part of one second before it reads. After
  a read it reads the messages (the open topic, the open threads, a
  moderator's queue) at most once more per five seconds, and the topic lists
  and the open topic's header at most once per thirty, which is how often
  they poll. A read restarts the
  polling timer of what it read, so a pushed read takes the place of a poll.
- **A stream that opens after a time without one reads once**, for the
  changes that went unheard: the tab was behind, the connection was lost,
  the server refused. The first stream of a page that has just loaded does
  not.
- **The polling of ADR-0032 is unchanged.** It is what a reader has when the
  stream is not there: a browser with no event streams, a stream refused at
  the connection limit, a write that did not pass through the wrapper.
- **nginx gives the stream a location of its own.** It passes events on
  unbuffered, waits ninety seconds for the app where the stream sends a
  comment every twenty-five, and counts open streams in their own
  per-address zone, fifty to an address. Counted with the rest, twenty
  readers behind one address would have held every connection that address
  is allowed.

## Alternatives rejected

- **WebSockets**, the owner's example. Two-way, which the board does not
  need: its writes already go by Server Actions. A route handler cannot
  upgrade a connection, so it means a custom server in place of the
  standalone one, or a second process and port, and nginx routing for it.
- **A hosted realtime service**, as the chat had. ADR-0032 removed it: paid,
  third-party, and a second source of truth beside the database.
- **Send the new message in the event.** One read fewer for each reader.
  The stream would then decide who may see a held or hidden message, a
  second copy of rules that leak when the copies drift.
- **Say in the event which topic changed.** Readers of other topics could
  skip the read. It tells every listener that something was posted in a
  topic at that moment, a held message included, and it saves nothing when
  the readers are all in the busy topic, which is when it matters.
- **Poll faster.** Nothing new to run. Two seconds costs five times the
  reads, all day, whether or not anything changed.
- **Watch the database for changes.** It would see writes made behind the
  server and work across processes. It holds a cursor open on the database
  for the life of the process and adds a failure the board does not have
  today; nothing but the tests writes to the board behind the server.
- **Read the topic lists on every change, like the messages.** Simpler: one
  pace for everything. A topic that never stops changing would then cost
  each reader 28 reads a minute where polling costs 12, and the read limit
  an address shares would cover ten readers in place of twenty-five.

## Consequences

- On a quiet board a new message, and a new topic, reach a reader in about
  a second. On a board that keeps changing a message can wait up to five
  seconds, and the topic lists and the open topic's header up to thirty. A
  reader's own counts still wait up to thirty, and a vote up to ten.
- The event names no topic, so a write anywhere on the board has every
  open board read its own topic again, and puts it on the five-second pace
  whether or not its topic was the one that changed.
- The writer's own page hears its own signal. It has already read
  everything on the action's answer, so it reads the messages a second
  time, and a reply that follows inside five seconds shows up to five
  seconds late on that page. Leaving the writer out by account would stop
  their other open windows from updating; telling one tab from another
  would need a tab's name on every action.
- A change costs each reader one read of the messages and at most one of
  the topic lists, each in place of a poll. A board that never stops
  changing costs each reader 18 reads a minute where polling alone costs 12
  (30 for 18 with a thread open). The read limit is still 300 a minute for
  an address: about sixteen such readers behind one address in place of
  twenty-five, ten with a thread open in place of sixteen. Those past it
  see their lists stop refreshing for the rest of the minute, as before.
  `rate-limit-tiers.spec.ts` now ties the limit to the stream's pace as it
  did to the polling's. A limit of 450 would keep the old numbers; this
  change leaves the limit where it was. Opening the stream is one read
  more.
- The app holds one open response and one timer for every board in front.
  A stream is closed when its tab goes behind and opened again when it
  comes back.
- A browser tries a stream it lost again by itself, and gives up for good
  one the server answers with an error. nginx answers so while the app
  restarts in a deploy, so the board tries a refused stream again itself,
  thirty to sixty seconds later, for as long as its tab is in front. Until
  then it polls.
- Who may open the stream is decided when it is opened. An account banned
  while its stream is open keeps it until the stream is next opened; it
  tells them that something changed and nothing more, and every read it
  sets off is refused.
- The fifty-first stream from one address is answered 429 by nginx. That
  board polls, as every board does, and asks for the stream again once
  every thirty to sixty seconds.
- A second app process would not hear the first one's signals: its readers
  would fall back to polling without any error. Running more than one
  needs a signal they all hear before this is worth having there.
- A write that does not pass through the board's action wrapper signals
  nothing. Today those are the tests' direct writes and an admin's
  announcement, which a reader learns of from their own counts, polled
  every thirty seconds, as before. A script or an admin page that changes
  the topics or the messages must signal for itself or wait for the poll.
- CI's end-to-end tests talk to the app, never through nginx. The location
  is covered by `nginx/nginx.conf.board-stream.spec.ts` and `nginx -t`, and
  was checked
  by hand on 2026-12-19 with the production image in front of a production
  build: first bytes at once over HTTP/2, the comment at 25 seconds,
  ordinary reads answered with fifty streams open, the fifty-first refused.
  It wants a smoke after deploy: open the board in two browsers, post in
  one, and watch `/api/board/events` stay pending in the other's Network
  tab.
