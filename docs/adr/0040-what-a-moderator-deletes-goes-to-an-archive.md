# ADR-0040: What a moderator deletes from the board goes to an archive

- **Status**: Proposed. The owner asked on 2026-12-26 for a moderator to
  delete any topic, tag, category or message thread, behind a question with
  a "soft delete" checkbox already checked, and for an archive page that
  finds and restores what was deleted. In the same talk they decided that
  only an admin may uncheck it, that any moderator may restore anyone's
  content, that nothing is left in its place, and that its author sees
  "Removed by a moderator". How it is stored, what a tag or category deleted
  for good means, and where the page and its link are, are this record's
  choices; merging the change that carries it accepts them.
  Amended by
  [ADR-0043](0043-a-board-moderator-does-what-an-admin-does-on-the-board.md)
  on 2026-12-28: any moderator may uncheck it and delete for good.
- **Date**: 2026-12-27

## Context

Until now a moderator could turn down a held message or remove its author
from the board, and nothing between: a public message could not be taken
down without taking its writer down too. A topic, a tag and a category could
not be taken down at all.

A tag and a category are not rows. A tag is text on each topic that has it,
and the categories are a fixed list in the code.

## Decision

**A delete archives, unless an admin says otherwise. An archived row keeps
its place and carries a stamp; an archived tag or category is listed, and no
topic is written.**

- **Each reason to hide a message has a stamp of its own**: archived itself,
  archived with its thread, archived with its topic, hidden with its author's
  removal. Restoring clears one stamp, so it brings back what that deletion
  hid and nothing more. A reply deleted before its topic stays deleted when
  the topic is restored.
- **A tag or category is archived by listing it** in `boardArchivedPicks`.
  Each read of the topics leaves out what is listed: the tag is on no topic,
  and the category's topics are shown under General. Restoring it takes one
  row away. General cannot be deleted.
- **What went with something is hidden from its authors too.** The label is
  for a message that was deleted itself. A reply that went with its thread,
  and a message that went with its topic, has nowhere to be shown.
- **Nobody writes into what is archived.** A message claims its topic, and
  the message it replies to, in the transaction that stores it, so one that
  races a deletion goes with it or is refused. A topic started with a tag
  that is deleted at that moment needs no claim: no read shows the tag.
- **The files follow.** The pictures, video and audio of archived messages
  leave the CDN, and come back when the messages do.
- **Deleting for good is an admin's**, and it is the one thing here that
  nobody can undo. A topic goes with its messages, votes and files. A tag or
  category comes off every topic and stays on the list, so that it cannot be
  used again.
- **The archive page is `/community/archive`**, not under `/admin`, which
  lets admins alone in. Anyone who is not a moderator is shown the not-found
  page.
  Its link is a row in the board's own panel, with the moderators' other
  rows.
- **Who did it goes in the audit log**, for each deletion and each restoring.
  The stamp has who archived a row and when, but restoring clears it.
- **A tag or category is deleted from the bar over the list it narrows**, not
  from its chips, which are links and stand on every topic.

## Alternatives considered

- **Moving archived rows to collections of their own.** Every id that points
  at them, from votes, replies and pictures, would have to move as well, and
  move back.
- **One "archived" flag for all reasons.** Restoring a topic would bring back
  the reply that was deleted from it a week before.
- **Writing an archived tag out of its topics.** Restoring it would have to
  remember which topics had it, and in which place.
- **Letting a tag deleted for good be used again.** The next topic could
  bring it straight back, and an admin who deletes a tag for good means it to
  stay away.

## Consequences

- A category that no topic is in has no chip to press, so it can be deleted
  only from its address, `/community?category=…`, until a topic is in it.
- A category cannot be brought back once an admin deletes it for good, short
  of a change to the database.
- The search reads every archived row and each archived message's words. It
  is for moderators, and the archive is small beside the board.
- After a rollback the older version knows none of the stamps and shows what
  was archived again, its pictures and video broken, until this version is
  back. What was deleted for good stays deleted.
