# A step meant to be skipped is left out, not written

On 2026-12-22 a batch of real runs on the Docker Mongo ended with a line
meant as a note that one step was skipped:

```bash
DATABASE_URL='mongodb://localhost:27018/boudreaux-e2e?replicaSet=rs0' \
  pnpm run mongo:restore "$ARCHIVE" > /dev/null 2>&1 & sleep 0; wait
echo "(restore into the same e2e db skipped)"
```

The shell ran it. The restore dropped and rebuilt every collection of
`boudreaux-e2e`, the E2E database, from an archive dumped from it seconds
before, so nothing was lost: it still held 474 documents in 115 collections.
Its output went to `/dev/null`, so the batch showed no sign it had run, and
the echo said the opposite.

Rules:

- A step that is not to run is not in the command at all. Say in prose that
  it was skipped; never write it with a note.
- A command that writes to a database never sends its output to
  `/dev/null`, so a run nobody meant shows.
- Read a batch command once more for every write before sending it, and
  name each write's target database.
- When a write that was not meant to run happens, check the target at once
  (counts, collections) and tell the user, even when it was a test database.
