# A `limit` needs a `sort` on Mongoose

Prisma reads `take` in `_id` order when a query names no `orderBy`. Mongoose
adds nothing: `find(filter).limit(1)` answers whichever match the query plan
reaches first, which can change when an index or the data does.

`VenueRepository.findByName` moved to Mongoose (#979) as `.limit(1)` alone. The
duplicate check compares the city of that one row, so of two venues with the
same name it could have compared the wrong one. The contract spec passed
either way, because the small collection was read in stored order.

Rules:

- When a Prisma query with `take` or `skip` and no `orderBy` moves to
  Mongoose, add `.sort({ _id: 1 })`.
- Assert the sort in the unit spec: a contract spec cannot prove an order the
  database happens to give.
- `limit(0)` is no limit in MongoDB, where Prisma's `take: 0` reads nothing.
