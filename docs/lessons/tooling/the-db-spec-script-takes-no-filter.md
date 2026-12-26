# `pnpm run test:db -- <path>` runs every contract spec

The script ends in its own arguments, so a path after `--` is not a filter:
the whole contract suite runs. To run one file (2026-12-26):

```bash
DATABASE_URL='mongodb://localhost:27018/boudreaux-contract?replicaSet=rs0' \
  VITEST_DB_SPECS=1 pnpm exec vitest run --project db-contract <path>
```

If the E2E Mongo container exits at once with code 133 or 14, read
`docker logs` for "No space left on device": Docker's own disk is full, which
the host's free space does not show. A container with its data in memory needs
none of it: `docker run --rm --tmpfs /data/db -p 127.0.0.1:27018:27017 mongo:7
--replSet rs0`, then `rs.initiate()`. Do not delete images or volumes that are
not yours to make room.
