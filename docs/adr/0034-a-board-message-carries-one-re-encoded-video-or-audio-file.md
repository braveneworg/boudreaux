# ADR-0034: A board message carries one re-encoded video or audio file

- **Status**: Proposed. The owner asked on 2026-12-19: "The moderator
  should be able to post videos and original audio content. They can extend
  this to users that request the ability to do the same", and "If a user is
  given the ability to posts videos and original audio content, then they
  can be exempted by the admin moderator only, while the other moderators
  that aren't admin can still approve their content." How a member asks,
  what a message can carry, the upload agreement and where the files live
  are this record's choices; merging the change that carries it accepts
  them.
  Amended by
  [ADR-0039](0039-a-board-message-holds-pictures-and-a-super-user-is-not-held.md)
  on 2026-12-26: a message can also hold pictures, a member "exempt from
  approval" is now called a super user, and a moderator can make one while
  approving what they posted.
  Amended by
  [ADR-0043](0043-a-board-moderator-does-what-an-admin-does-on-the-board.md)
  on 2026-12-28: any moderator makes a super user by name, too.
- **Date**: 2026-12-19

## Context

A message on the board was words only
([ADR-0032](0032-the-community-is-a-message-board-that-polls.md)). The site
already takes files from users, for submissions: a file is decoded only in
an isolated Lambda
([ADR-0026](0026-user-files-are-decoded-only-in-an-isolated-lambda.md)),
and its re-encoded copy reaches the CDN only while its submission is
approved
([ADR-0027](0027-an-attachment-reaches-the-cdn-only-while-its-submission-is-approved.md)).
The owner asked in the same list for the submissions feature to be removed,
and for video and audio to live on the board.

Two facts carried over. The media bucket is served whole by the CDN, so a
file written there is public to anyone who holds its address. And the board
already holds a message back from everyone but its author and the
moderators: a message with a link, until a moderator approves it.

## Decision

**A message that starts a thread may carry one video or audio file. The
file is uploaded to the private bucket, re-encoded by the Lambda that
re-encodes a submission's attachments, and is on the CDN only while its
message is public.**

- **Who can attach.** A board moderator and an admin always can. A
  moderator lets a member attach by naming them, in the board's "Who can
  attach" view, and takes that back there. The view lists who attaches by
  that leave: not a moderator or an admin, who attach without it, and not a
  member removed from the board. A member asks a moderator in words, on the
  board; nothing in the software takes the request.
- **Held unless exempt.** A message that carries an attachment from a
  member a moderator let attach is a held message: any moderator approves
  or removes it. An admin, and only an admin, exempts a member, and what
  they attach is then public at once. Taking the leave to attach back ends
  the exemption with it. The rule that holds a link is separate and still
  applies to an exempt member.
- **One attachment, on a message that starts a thread.** A reply carries
  none, and a message still needs words. Pictures are refused: a message
  carries video or audio.
- **A file is a draft attachment before it is posted.** The browser puts
  the file in the private bucket by a presigned upload and confirms it,
  which starts its re-encode. A member holds one draft at a time. The
  first message they post once it is ready carries it: the message's own
  transaction claims the draft, so it is posted once however many requests
  carry its id. A message posted sooner goes without it, and the row under
  the message field says so; a file on its way never holds a message back.
  Confirming one upload twice answers the same draft.
- **The upload agreement applies.** A member who has not accepted it is
  asked to when they pick their first file, and nothing is uploaded unless
  they agree.
- **The pipeline is the submissions' own, under a new job kind.** The
  shared contract gains the kind `board-reencode`, which only changes the
  signing key; the Lambda's code is unchanged. The board has its own signed
  callback and progress routes. The limits are ADR-0026's: audio up to
  50 MB, a video up to 500 MB and ten minutes, kept at 720p. An upload
  counts against the same hundred-a-day allowance as a submission's.
  Amended 2026-12-24: the allowance is spent when an upload address is
  issued, after everything else that can refuse the request, so a request
  that is refused costs nothing.
- **The files follow who may see the message**, as ADR-0027 has them
  follow a submission's approval. They are published before a public
  message is stored and before a held one is approved, and taken back if
  that write did not make the message public. Removing a member from the
  board takes the files of their messages off the CDN, and letting them
  back puts the files there first. Removing a held message deletes its
  attachment. Taking a member's leave to attach back, or removing them
  from the board, discards their draft, unless it is still being
  processed: its files are still being written, so it stays, unposted,
  until its author removes it.
  - Amended 2026-12-24: any change that leaves a member unable to attach
    discards their draft, returning a moderator to a plain member
    included, and it is decided from the member as stored once the change
    is written, so a member who can still attach keeps theirs.
  - Amended 2026-12-24: a draft still being processed then is no longer
    left for its author: it is discarded when its re-encode settles, ready
    or failed, unless its holder can attach again by then. A re-encode
    that never answers never settles, so that draft still stays until its
    author removes it.
  - Amended 2026-12-24: the removal of a draft that is still being
    processed is accepted, though the composer does not offer it yet. The
    row is marked discarded (`discardedAt`; a row without it is not
    marked) and is no draft from then on; the row and its files are
    deleted when its re-encode settles. A marked row whose re-encode never
    answers, or whose settle step fails, stays with what was written, and
    nothing sweeps it: the upload expires after a day, and a re-encode
    unanswered for seventeen minutes reads as failed, so a removal from
    then on deletes the draft at once.
  - Amended 2026-12-25: the composer offers it. A draft attachment shows
    Remove while it is being processed too. A file cancelled once its
    confirm had gone is a draft attachment when the confirm answers well,
    so the browser asks for its removal; one cancelled before the confirm
    was sent is not confirmed.
  - Amended 2026-12-25: every change the board makes to who can attach
    goes through one module (`BoardStandingService`), which discards the
    draft as above. Three more ways to lose the right to attach are known
    and not handled: the account is suspended, an admin's site role is
    lowered, the account is deleted. Each is made through the auth
    library's admin plugin, which no application code calls, so nothing of
    the board's runs when one happens and the draft is not discarded then.
    A suspension is no part of a member's standing, so a suspended
    account's draft is kept through it. A former admin whom no moderator
    let attach is refused when they post theirs, and can still remove it.
    The draft of a deleted account stays in the private bucket. One
    exception: a draft of a former admin or of a deleted account that was
    still being processed is discarded when its re-encode settles, as any
    draft is whose holder cannot attach by then.
  - Amended 2026-12-25: the four writes that change who may see a message
    go through one module (`BoardAttachmentFiles`): a post, a moderator's
    decision, a member's removal and their return. A caller states which
    it is and hands over the write. The module publishes first, runs the
    write, and takes the files back unless the message is public once the
    write is over, read afresh; it deletes a removed message's attachment;
    and it decides which address a reader is sent. None of the rules above
    changed, what is logged and what is swallowed included. The module
    owns an attachment from the moment a message claims its draft; until
    then it is the draft module's (`BoardAttachmentService`).
- **A message that is not public plays from a board address.**
  `GET /api/board/attachments/[id]/file` sends whoever may see the message
  on to the file: a short-lived signed link to the private copy, or the CDN
  once the message is public. Everyone else is answered not found, and the
  answer is never cached. What the board sends a reader therefore never
  holds a private key or a signed link.

## Alternatives rejected

- **A request button, and a list of requests for moderators.** It reads the
  owner's "users that request" most literally. It is a queue with states of
  its own to build and to moderate, for something a message to a moderator
  already does. Letting attach by name is the part both designs share, so
  the queue can be added on top of it.
- **Attachments on replies.** A thread is one level deep and set small; a
  player in every reply changes what a thread is, and each one is another
  file for a moderator to hear.
- **Hold a message back until its file is ready.** The first build did:
  the composer sent the draft with every message, and the server refused
  one that was not ready. A member whose video was processing could then
  start no thread in any topic, for as long as it took.
- **Several attachments on one message**, as a submission holds ten. The
  submission's page was built around its attachments. A message is words.
- **A second re-encoder for the board.** It would be a second copy of the
  one part of the site that opens files strangers made.
- **A signed link in the message a reader is sent.** It needs no route. A
  link expires while the page stays open, the board reads its messages
  again every ten seconds and each read would sign every link again, and a
  player's address would change under it.
- **Publish at upload, and trust the held message to hide the file.** The
  media bucket is public by address (ADR-0027); a member would hold a
  public link to a file no moderator had heard.
- **Any moderator may exempt.** The owner reserved it for admins.
- **Keep the attachment of a removed message.** Only its author sees a
  message a moderator removed. The file was refused; it is deleted.

## Consequences

- A change to the shared contract runs the re-encoder Lambda's deploy
  workflow, although its code did not change.
- Published files sit under the prefix the submissions used,
  `media/submissions/`. The name will outlive the feature it was named for.
- Approving a message with an attachment copies its files before the
  decision is written. A copy that fails fails the approval, and the
  message stays held.
- Two moderators can decide on one message at the same moment, and two
  requests can post one draft. The one whose write did not hold takes the
  files back only if the message is not public after all, read afresh.
  Letting a member back does the same. When that cannot be read the files
  come off: a public message that will not play is the lesser fault.
- A moderator decides only on a held message, so no single public message
  can be taken down (ADR-0032). What a moderator or an exempt member
  attaches stays up until its author is removed from the board, and a
  moderator or an admin cannot be removed.
- Taking a removed member's files off the CDN is best effort: a storage
  failure is logged and the removal stands. No page shows the files, but an
  address someone kept would still answer until they are taken off.
- A draft a member never posts stays until they remove it: one re-encoded
  copy for each such member in the private bucket. Nothing sweeps them.
- A player on a held message asks the board address for every range it
  reads, and each counts against the reader's read limit.
- The audio player is the browser's own, on a file a member uploaded, so it
  has no caption track. It joins the submission gallery in the one scoped
  exception to the captions lint rule.
- The schema only gains: a table for attachments, and four fields on a
  board member. Nothing is removed or retyped.
- Nothing tells a member that a moderator let them attach. They see the
  button the next time the board reads who they are.
