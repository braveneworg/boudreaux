# A `limit` needs a `sort`

Mongoose adds no order of its own: `find(filter).limit(1)` answers whichever match the query plan
reaches first, which can change when an index or the data does.

`VenueRepository.findByName` moved to Mongoose (#979) as `.limit(1)` alone. The
duplicate check compares the city of that one row, so of two venues with the
same name it could have compared the wrong one. The contract spec passed
either way, because the small collection was read in stored order.

Rules:

- A query with `limit` or `skip` and no order of its own gets
  `.sort({ _id: 1 })`.
- Assert the sort in the unit spec: a contract spec cannot prove an order the
  database happens to give.
- `limit(0)` is no limit in MongoDB. A caller that can pass 0 is answered
  before the query.
