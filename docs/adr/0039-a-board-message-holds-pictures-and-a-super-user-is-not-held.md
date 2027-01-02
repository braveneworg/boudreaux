# ADR-0039: A board message holds pictures, and a super user is not held

- **Status**: Proposed. The owner asked on 2026-12-26 for pictures in topics
  and threads, with the text running round each in one of three ways and an
  optional song under it, and for the topic editor to be the same editor,
  with music and video too; for a moderator to approve a picture before other
  users see it; and that "when the moderator approves any content (video,
  audio, or pictures), they can choose to make the user that created it a
  super user that can upload content without any future approval needed".
  What a message can hold, how a description is stored, where the files live and which songs can be
  picked are this record's choices; merging the change that carries it
  accepts them.
  Amended by
  [ADR-0043](0043-a-board-moderator-does-what-an-admin-does-on-the-board.md)
  on 2026-12-28: the switch in the list of who can attach is every
  moderator's.
- **Date**: 2026-12-26

## Context

A message carries at most one video or audio file, only on a message that
starts a thread, and only from a member a moderator let attach
([ADR-0034](0034-a-board-message-carries-one-re-encoded-video-or-audio-file.md)).
It refuses pictures. Such a message is held for a moderator unless an admin
has exempted its author.

A picture is not an attachment in another format. It sits inside the words,
a message may have several, a reply may have them, and any member may post
one.

## Decision

**A message or a reply holds up to four pictures inside its words. Each is
re-encoded before anyone sees it, and a message with one is held unless its
author is a moderator, an admin or a super user.**

- **Any member may post a picture.** Nobody has to let them, as they must
  for video and audio: every picture of theirs waits for a moderator.
- **A picture is a row of its own, named by the body.** The stored body holds
  an empty `<figure>` with the picture's id and its wrap, `left`, `right` or
  `none`, and never an address. What the reader is served is decided when
  they read: a board address that answers the author and the moderators
  while the message is held, and the CDN once it is public. The description
  and the song are on the row.
- **Pictures have their own collection**, `BoardPicture`, and are not a new
  kind of attachment. The version before this one reads every attachment as
  video or audio, so a rollback would have met rows it cannot show.
- **The pipeline is the attachments'**, under the job kind
  `board-picture-reencode`: private bucket, isolated Lambda, signed callback,
  the shared daily allowance and the upload agreement. The files follow who
  may see the message, as ADR-0034 has them.
- **A picture that is never posted** stays its author's alone. Twelve of them
  are kept for each member; one more deletes the oldest.
- **Super user** is the name for a member who was "exempt from approval", and
  the stored field is the same. It now covers pictures too, and it brings the
  leave to attach with it. A moderator can make someone one while approving a
  message of theirs that carries a file. The server is given the message, and
  refuses one that is not approved or carries no file, so a moderator cannot
  do it for a member whose uploads nobody has seen. That replaces ADR-0034's
  rule that only an admin can. From the list of who can attach it is still
  an admin's switch, and a moderator ends it there by taking the leave to
  attach back.
- **A link still holds a message**, a super user's too. The owner's words
  are about uploads.
- **The song is one of the label's own**, picked by a search of the songs on
  published releases, by any member. It is not an upload, so there is nothing
  in it to approve. A song whose release is taken down goes quiet: the
  picture stays, without its player.
- **A topic's description is a message of that topic**, marked
  `isDescription`. The owner asked for the topic editor to be the message
  editor, with pictures and with video and audio, so a description follows
  every rule a message does: who may attach, what is held, whose yes makes a
  super user, where the files live. It is in no list, count or search, and
  takes no votes and no replies. A few paragraphs of words are shown in the
  topic's header, which stays over the messages in a roomy window. A longer
  one, one with a picture, video or audio, and one that waits are shown under
  it and scroll away with the messages, or they would cover them. It may be
  empty, and holds up to 600 characters. Amended 2026-12-28: the header
  stays in no window. The whole topic scrolls away with its messages, so
  they have the pane, and Show topic brings it back over them. A longer
  description is still under the header, at its full width. Amended
  2026-12-29: the topic is in front of its reader as it opens. The list
  still opens at its newest message, so the topic is drawn over the
  messages wherever the one that heads the list is not in sight from its
  top. It goes when the reader scrolls the messages themselves or presses
  Hide topic, and not when the page scrolls them to a message that
  arrived. Show topic brings it back, and at the top of the list the topic
  heads it as before, with nothing over it. Amended 2027-01-01: the topic
  heads the list once its first message is read. A long topic is read in
  parts, the newest first, and the topic headed whichever part the list
  had reached. A reader who scrolled up faster than the earlier messages
  came met the topic there, and lost it again as they arrived. Until the
  first message is read, the top of the list is the line that says earlier
  messages are loading: the topic is left out of the list, and Show topic
  stays offered. The page the server sends still has the topic at the top
  of the list, where nothing has scrolled yet.
- **The topic is listed at once; only its description waits.** The title and
  tags carry no files. Holding the whole topic would hide a conversation
  that others could already join.
- **A topic started before this keeps its plain text**, which is shown as it
  was. Nothing is migrated.

## Alternatives considered

- **Pictures as attachments**, with the limit of one lifted. The body would
  still need a place for each, and the older version cannot read them.
- **An `<img>` with its address in the stored body.** The address changes
  when a message is approved or its author removed, so every change of
  standing would rewrite bodies.
- **A description with files of its own**, beside the message's. It would
  need its own queue, its own approval and its own rules for who may read a
  file: the message's, written twice.
- **Super user as a new field beside the exemption.** Two names for one fact,
  and two places to end it.

## Consequences

- A moderator has more to look at: before this, only members who were let
  attach could make a message wait for a file.
- One yes from any moderator lets a member post files unseen. An admin or a
  moderator can take that back, but not what was posted meanwhile.
- The words that wrap a picture are laid out by the width of the message, not
  of the window: in a narrow message each picture has a line of its own.
- After a rollback the older version knows nothing of pictures. A message
  with one that a moderator approves there is public without its files, and
  its picture stays broken once this version is back. Removing its author
  from the board and letting them back publishes the files again. A member
  removed there keeps their approved pictures on the CDN until they are
  removed again here.
- After a rollback the older version shows a description written here as the
  topic's first message, and a post there counts it as one. It is back in its
  place once this version is, and the count is right again from the next
  message in the topic.
- A topic opens at its newest message, so in a busy one a description with
  files is read by scrolling up.
