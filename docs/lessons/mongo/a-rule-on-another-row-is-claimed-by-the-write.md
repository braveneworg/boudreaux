# A rule on another row is claimed by the write it guards

Two transactions conflict only when both write the same document. A write
that is allowed only while another row says so does not conflict with the
write that changes that row, unless it writes the row too.

## What failed

Whether a member may take part on the board is on their member row.
Posting inserts a message and rewrites its topic's count; removing a member
stamps the member row and hides their messages. The two wrote no row in
common, and the service checked the member as read before the write began.
A member removed while their message was on its way kept a public message
that nothing later hid, and a new topic and a vote had the same hole. The
architecture review of 2026-12-23 found it by reading. On the Docker Mongo,
29 of 36 raced messages stayed for a reader, and 22 or 23 of 36 topics.

Reading the member row inside the message's transaction was not enough. A
transaction reads from its snapshot, and a removal that commits after the
snapshot changes nothing it sees: with the read alone, 14 to 17 of 36
messages still stayed.

## Rules

- A write that depends on another row writes that row first, in its own
  transaction (`claimRow`), and reads the rule there, after the claim. The
  write that changes the rule then conflicts with it, and whichever runs
  second sees the other. The board's is `claimWritingMember`
  (`src/lib/repositories/_internal/board-member-claim.ts`).
- When the row may not exist yet, the claim makes it. Two transactions that
  make it collide on its unique index; with no row there is nothing to
  conflict on.
- Refuse by throwing a `DataError` inside the work. It has no retry label,
  so the transaction ends there and stores nothing.
- A check made before the transaction may stay as the quick answer to the
  common case. It is never the one that counts.
- Prove it with a race against the write that changes the rule, and prove
  the race by taking the claim out and leaving the read
  (`testing/a-race-spec-is-proved-by-removing-the-lock.md`).
- It costs one more write for each guarded write, and one owner's guarded
  writes run in turn. Say so where the decision is recorded.
- The claim moves the row's `updatedAt`. Before adding one, find every read
  that sorts or filters on that stamp: the admin's list of moderators was
  sorted by it, and a moderator would have moved up each time they wrote.
  The list now has an order of its own (`inModeratorListOrder`).
