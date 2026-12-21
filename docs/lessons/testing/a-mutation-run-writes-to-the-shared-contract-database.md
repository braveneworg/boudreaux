# A mutation run writes to the shared contract database

To prove the connection spec catches Mongoose's index creation being
switched on, a mutation run turned `autoIndex` on in the schemas and the
connection. The spec's case for it used a database of its own, but the
other cases in the file ran on the application connection against
`boudreaux-contract`, and Mongoose built all 142 Prisma-named indexes
there. The next spec to seed two sample banners (both `slotNumber: 1`)
failed on a unique index CI's empty database never has (2026-12-20).

The same day a run of 62 mutations of the board repositories reported every
one caught, and a change to a comment "caught" too. One mutation had stored a
message outside its transaction; the row stayed, and each run after it failed
on that row. On a clean database two of the 62 survived, and one was a rule no
contract held.

Rules:

- A mutation that changes what a write or a connection does to the
  database changes the shared contract database too, not only the case
  watching for it. Run such a mutation against a database of its own
  (`DATABASE_URL='mongodb://localhost:27018/boudreaux-mutation-<id>?replicaSet=rs0'`),
  and drop that database afterwards.
- When a contract spec fails on an index or row no spec made, look at
  what the last runs, mutation runs included, left in
  `boudreaux-contract` before changing the spec or its sample rows.
- Put back only what the run made. The indexes specs create for
  themselves (`ensureUniqueIndex`) stay.
- Drop that database before each mutation too, not only after the run.
- Run the specs unchanged before the first mutation and after the last. If
  either fails, none of the results count.
- Print which test failed. One unrelated test named for every mutation is the
  baseline failing.
- A contract spec that expects a write to store nothing deletes, in
  `afterAll`, the row a broken write would have left.
