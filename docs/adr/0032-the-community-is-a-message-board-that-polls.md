# ADR-0032: The community is a message board that polls

- **Status**: Accepted (the owner approved the build on 2026-12-18; the
  address and the announcements were the owner's choices on 2026-12-17)
  Amended by
  [ADR-0033](0033-the-board-is-told-when-to-read-again.md) on 2026-12-19:
  the board still polls as described here, and is now also told when to
  read again, so "nothing is pushed" no longer holds.
  Amended by
  [ADR-0043](0043-a-board-moderator-does-what-an-admin-does-on-the-board.md)
  on 2026-12-28: any moderator lets a removed member back.
- **Date**: 2026-12-18

## Context

The site had a live chat: one room in a drawer, pushed over a third-party
realtime service, with its own users, bans and abuse reports. In December
2026 the owner asked to replace it with a full-page message board at `/community`,
modelled on topics and threaded messages, and to delete the chat once the
board was approved. Chat history is not carried over.

`/community` was already taken: since 2026-11-14 it was the **community
page**, the listing of user submitted content, with a deep link the approval
emails and share rows had handed out (ADR-0030).

The site also already had an admin screen that sends a text message to every
opted-in subscriber, called Announcements.

## Decision

**The community is a message board at `/community`. It reads from the
address, keeps itself current by polling, and has a moderation of its own.**

- **The board takes `/community`; the submissions move beneath it.** The
  community page is now `/community/submissions`, with its form, its owner's
  list and its edit page under it. Every address it had answers a permanent
  redirect, the deep link's `?submission=` and `?user=` included. The proxy
  answers them: a page under the root loading boundary cannot send a real
  redirect status (ADR-0030 found the same of a `404`).
- **What is open is in the address.** `?topic=<id>` opens a topic and
  `?view=` one of the board's views; moving between them pushes history and
  fetches no page. So a topic can be linked, Back works, and a link still
  works before the page hydrates.
- **The board polls; nothing is pushed.** While its tab is visible, an open
  topic asks for its messages every ten seconds, and the topic list, the
  topic's header and the reader's own counts every thirty. Each list has one
  owner, so a second reader of the same list reads the cache. A member's own
  message appears when the server has stored it, never before.
- **Anyone reads; a signed-in user with a username takes part.** Starting a
  topic, posting, replying and voting need both. A reader who lacks either
  is told which, where the editor would be.
- **A moderator is a role on the board, not on the site.** An admin gives
  and takes it by username; admins moderate without it. It reaches nothing
  outside the board, and a manager (ADR-0025) can hold it too.
  - Amended 2026-12-28: an admin can give the role by the user's email as
    well as by their username, in one field: what holds an `@` is read as
    an email, and is matched whatever its case, since an account keeps
    its email as it was typed. An email two accounts hold in different
    capitals is refused. The page answers with the username the email
    belongs to. A
    user with no username is refused, since the role is taken back by
    username and the list would show nobody to take it from. It is still
    taken back by username alone.
- **A message with a link is held until a moderator approves it.** Its
  author and the moderators see it, labelled as awaiting approval; nobody
  else does, and it counts nowhere. A moderator's own message is not held.
- **Removing a member hides, and deletes nothing.** The member can still
  read. Their messages and topics leave the board; a message others
  answered stays as a placeholder with no author and no words, so the
  answers keep their place. An admin can let the member back, and
  everything returns.
  - Amended 2026-12-23: a new message, a new topic and a vote each write
    their member's row first, inside their own transaction, and are refused
    there when it says removed. Before, a write was checked only against
    the member as read before it began, and shared no row with a removal:
    one already on its way was stored after the removal had hidden the
    rest, and stayed on the board. Now the two conflict and run in turn: a
    write that runs second is refused, and a message or topic that ran
    first is hidden by the removal with the rest. It costs one more write
    for each message, topic and vote, and two writes by one member at once
    run one after the other. Every member who writes now has a row. The
    admin's list of moderators and removed members put the row written
    last first, which would have moved a moderator up each time they
    wrote. It now lists the removed members first, the most recently
    removed at the top, then the moderators by username, and nothing a
    member writes themselves moves them.
  - Amended 2026-12-25: removed outranks the rest. What a user is to the
    board is one value, their standing (`CONTEXT.md`), derived in one
    module (`board-standing.ts`) from their account and their member row,
    for the reader of a page and for a member someone names alike. A
    removed member's standing is removed and nothing else, whatever their
    row and their site role still say. Before, five answers read the admin
    role or the moderator role first. A removed admin was refused a leave
    to attach, and the moderator role, as "an admin, who can already". A
    removed member who is an admin, or whose row still holds the moderator
    role, could not be removed again, as any other removed member can. A
    removed admin could still exempt a member from approval. What the row
    holds stays on it and decides again once an admin lets the member
    back, and taking a leave or the moderator role back still acts on what
    the row holds, removed or not. One thing standing does not decide:
    giving and taking the moderator role and letting a member back are an
    admin's, and the site's action gate decides who is one by the site
    role alone, so an admin who was removed from the board can still do
    all three, and let themselves back.
- **A message is stored as sanitized HTML.** Paragraphs, bold, italic and
  `https` links that open in a new tab with
  `rel="noopener noreferrer nofollow"`; nothing else survives the write. A
  mention is the text `@name`, made bold on the server when it names a
  user.
- **Threads are one level deep and hold at most 100 replies.** A reply is
  answered by another reply in the same thread.
- **The board's Announcements are the text announcements.** Every
  announcement an admin sends is listed, read-only, without the opt-out
  line a text carries. One is unread until its reader next opens the list.
- **Report abuse files the site's existing abuse report**, by username.

## Alternatives rejected

- **Keep `/community` for the submissions and put the board elsewhere.** No
  redirects to keep, and the menu's Community would have led away from the
  thing the owner calls the community.
- **Push new messages over the chat's realtime service.** Messages would
  arrive at once. It keeps a paid third-party dependency, a second source of
  truth beside the database, and a connection per reader, for a board whose
  messages are read minutes apart. Ten seconds is not noticed on a board.
- **Hold open-ended client state for what is open.** Simpler to write; no
  topic could be linked, and Back would leave the board.
- **Make moderators a site role, like managers.** One list of roles. A site
  role is read by every admin gate; a board moderator would have needed an
  exception in each.
- **Delete a removed member's messages.** Nothing to hide and nothing to
  restore; a mistaken removal could not be undone, and every thread they
  answered in would lose its sense.
- **Publish a link at once and take it down on a report.** No wait for the
  author. A new board with open sign-up is where link spam goes first.
- **Store what the editor emits and sanitize on read.** One less step at
  write time, and every reader of the column forever trusted to sanitize.
- **Give the board announcements of its own.** A second place to write the
  same news, and a second thing to forget.

## Consequences

- The proxy now runs on `/community` and on each old submissions address.
  Removing a redirect breaks links in approval emails already sent.
- A reader sees a new message up to ten seconds late, and a change to the
  topic list, a topic's header or their own counts up to thirty. An open
  topic costs 12 small reads a minute, 18 with a thread open, and one more
  per interval for each further page scrolled to. The read limit is per
  address and set at 300 a minute, about twenty-five readers behind one;
  those past it see their lists stop refreshing for the rest of the minute.
  A board that outgrows this needs one "what changed" read in place of
  several.
- An announcement is public to every signed-in user the moment it is sent.
  The admin's page says so above the form.
- A held message waits for as long as no moderator looks. With no
  moderators named, only admins can approve.
- The counts a topic and a message show are stored on the row and adjusted
  on each write that changes what the public sees; a write that misses one
  leaves a wrong count until the next.
- Trending ranks at most the 200 topics most active over the last seven
  days, by their public messages and votes, and lists the others after
  them, newest first. Both counts are read whole on every request for a
  page of Trending; a board far busier than this one needs a stored score.
- Messages cannot carry images. The owner's brief asks for them, held like
  links; they are not built, and how they are stored is not decided here.
- The live chat's code, its Pusher settings and its three packages were
  removed in the change after the board's. Its three models (`ChatMessage`,
  `ChatUser`, `ChatRateLimitLog`) stay in the schema for one more release
  and are dropped in the next, so the version before can still be rolled
  back to. No code reads or writes them in between.
- A rollback to a version that still has the chat needs the six Pusher
  values, which the host no longer gets from `main`. Start that rollback
  from the target version's tag, so its own workflow passes them, and keep
  the six repository secrets until the models are dropped. _The models were
  dropped 2026-12-19, in the version after v4.504.0; the collections were
  left in place. Once that version is live, the secrets may go._
- Someone whose chat was disabled does not start out removed from the
  board. The list of users reported for abuse moved to the board's admin,
  at `/admin/community/reported-members`, where an admin removes a reported
  member from the board or lets them back.
- Nothing adds a banned identity any more, or lifts one: the chat's admin
  screen was the one place that did either. The check at sign-in still reads
  the existing ones, by account and email, so a ban in force stays in force
  until its row is changed in the database. Bans by browser fingerprint were
  checked only by the chat and are no longer checked at all.
