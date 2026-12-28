# ADR-0043: A board moderator does on the board what an admin does there

- **Status**: Proposed. The owner asked on 2026-12-28 that "a moderator
  should be able to do everything a moderator can on the community message
  board", and, shown that every power a moderator then had already worked,
  chose to give moderators the four things the board kept for admins:
  letting a removed member back, the list of removed members, making a
  super user by name, and deleting for good. Where the list is, and what
  stays an admin's, are this record's choices; merging the change that
  carries it accepts them.
- **Date**: 2026-12-28

## Context

A board moderator approved held messages, removed members, let members
attach, archived and restored. Four things were an admin's alone, each by a
choice the owner had made:

- Letting a removed member back, and the list they are on
  ([ADR-0032](0032-the-community-is-a-message-board-that-polls.md)). The list
  was on `/admin/community/moderators`, which the proxy closes to anyone who
  is not an admin.
- Setting a super user by name, from the list of who can attach
  ([ADR-0034](0034-a-board-message-carries-one-re-encoded-video-or-audio-file.md),
  [ADR-0039](0039-a-board-message-holds-pictures-and-a-super-user-is-not-held.md)).
- Unchecking "Soft delete", which deletes for good
  ([ADR-0040](0040-what-a-moderator-deletes-goes-to-an-archive.md)).

A moderator could remove a member and could not undo it, and could archive
and not finish the job. Each needed an admin.

## Decision

**On the board, a moderator does everything an admin does. An admin's site
role adds only the pages that are the site's.**

- **Letting back.** Any moderator lets a removed member back. The service
  refuses whoever is not a moderator, as it does for a removal.
- **The removed members are listed at `/community/removed-members`**, not
  under `/admin`. Anyone who is not a moderator is shown the not-found page,
  as on the archive. Its link is a row in the board's own panel, under the
  archive's. The admin's page of moderators still lists them too.
- **A super user by name.** The switch in the list of who can attach is
  every moderator's.
- **Deleting for good.** Any moderator may uncheck "Soft delete". The
  question still opens checked, each time.
- **What stays an admin's**: saying who is a moderator, and the reported
  members, whose list shows email addresses and is the site's abuse
  reports. Both are under `/admin`.
- **The rule about rank is unchanged.** A moderator cannot remove an admin
  or another moderator, and a removed admin moderates nothing.

## Considered and rejected

- **Only letting back.** It closes the one asymmetry and leaves a moderator
  asking an admin for the rest. The owner chose all four.
- **Moving the removed members off the admin's page.** An admin reads who
  moderates and who is removed in one place, and nothing is gained by taking
  half away.
- **A view on the board itself for the removed members**, like who can
  attach. It needs a route, a query and a view for a list that is short and
  seldom opened. The archive is a page for the same reason.
- **Letting moderators name moderators.** Nobody asked, and it would let one
  trusted member hand the board to anyone.

## Consequences

- One moderator can delete a topic and everything under it with no way
  back, and can undo another moderator's removal. Deleting was already
  written to the audit log with who did it; letting a member back is now
  written there too, since it leaves no stamp on the member's row.
- An admin who was removed from the board can no longer let anyone back
  from the admin's page, themselves included: the service asks for a
  moderator, and a removed admin is not one. Another moderator has to.
- Any moderator can make a member a super user without having seen
  anything they uploaded. Before, that took an admin, or an approved upload.
- `isBoardAdmin` is gone: the board asks nowhere whether a moderator is
  also an admin. `isAdmin` on the viewer is left for the links to the
  site's admin pages.
- After a rollback the older version refuses these four to a moderator
  again, and stores nothing differently.
