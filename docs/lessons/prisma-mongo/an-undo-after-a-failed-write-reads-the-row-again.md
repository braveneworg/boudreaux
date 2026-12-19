# An undo after a failed write reads the row again

A write that needs something done first (files published, a lock taken)
is often wrapped so that a failure undoes the first step. The undo is only
right when the write failed because nothing changed. When it failed because
another request made the same change first, the undo takes away what that
request now depends on.

## What failed

The board publishes an attachment's files before the write that makes its
message public (ADR-0034), and took them back when the write failed:

```ts
await attachmentStore.publish(keys);
try {
  return await BoardMessageRepository.create(data, draft.id);
} catch (error) {
  await attachmentStore.unpublish(keys);
  throw error;
}
```

Two requests that posted one draft at the same moment both published. One
`create` claimed the draft; the other found it claimed and threw. The loser
then unpublished the files of the winner's public message. The code review
of 2026-12-19 found it by reading. Letting a member back had the same
fault: the write that shows their messages committed, a recount after it
failed, and the files of a member who was back came off the CDN, with the
retry refused because they were no longer removed.

The approval path already had the right shape, written for two moderators
who approve at once. It was not reused, because the three undos were
written as three inline `catch` blocks.

## Rules

- An undo in a `catch` reads the stored state again and undoes only what
  that state does not need. The value in hand is from before the write.
- Decide what the undo does when that read fails. For files on the CDN the
  answer here is that they come off: a public message that will not play
  is the lesser fault than a file nobody may see left public.
- A second inline copy of an undo is the moment to share it. The board's
  is `takeBackUnlessPublic` in `board-attachment-cleanup.ts`.
- The spec for a wrapped write has a case where the write fails and the
  stored state says the change is there all the same.
