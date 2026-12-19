# A delete names the state it read

Reading a row, checking it, and then deleting it by id is two steps.
Another request can change the row between them, and the delete by id
removes whatever the row has become.

## What failed

Removing a member's draft attachment (ADR-0034) read the row, checked that
it was theirs and still a draft, then ran `delete({ where: { id } })` and
deleted its files. A message posted in between claims the draft in its own
transaction. The delete then removed the attachment of a message that had
just been posted, and its private files with it; its published files
stayed on the CDN with no row left to take them off. The code review of
2026-12-19 found it by reading.

The same review found the reverse on the confirm of an upload. A confirm
sent twice found "this member already holds a draft", took that for a
refusal, and deleted the upload: the one the first confirm's draft was
made from, which its re-encode was about to read.

## Rules

- A write that depends on a check carries the check in its `where`:
  `deleteMany({ where: { id, AND: [isUnset('messageId')] } })`, and the
  caller acts on the count. `BoardAttachmentRepository.removeDraft` answers
  whether it deleted, and files are deleted only when it did.
- "Already exists" on a create may be this request's own earlier attempt.
  Before refusing, and before deleting anything, compare what exists with
  what was asked for; the same thing is answered as done.
- A cleanup that deletes "what no row points at" checks that no row points
  at it at the time it deletes, not at the time it started.
- The contract spec has both cases on a real database: the row in the
  state the delete names, and the row after the other write.
