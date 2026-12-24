# An `it.each` row varies only what the code under test reads

On 2026-12-23 the spec for "a second confirm of one upload runs no second
re-encode" (`board-attachment-actions-confirm.spec.ts`) was written with one
row for each state the first re-encode could have ended in:

```ts
it.each(['succeeded', 'failed'] as const)(
  'runs no second re-encode for a draft whose first one %s',
  async (reencodeStatus) => {
    repository.findDraftOf.mockResolvedValueOnce(
      boardAttachmentRecord({ id, uploadKey, reencodeStatus })
    );
    …
```

The rows were meant to show that a failed draft is not retried either. The
confirm reads only the `uploadKey` and the `id` of the draft it finds. The
status is read by the job runner alone, and the runner was a mock. Both rows
ran the same lines, and the comment above them described a gate the spec
could not reach. Three mutation runs did not show it, because every mutation
failed both rows together. A reviewer found it by asking which line read the
field.

Rules:

- For each value an `it.each` varies, name the line under test that reads
  it. When no line does, it is one case: write it once, and say in a comment
  what the code does not look at.
- Rows that pass and fail together under every mutation are one test.
- "It does the same whatever the state" is proved by one case and by the
  code not reading the state. A row for each state proves it only when
  whatever reads the state is real in that spec.

The same rule for a mock nothing consumes:
[`unconsumed-once-mocks-leak.md`](unconsumed-once-mocks-leak.md).
