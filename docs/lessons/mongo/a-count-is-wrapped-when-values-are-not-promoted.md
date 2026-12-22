# A count is wrapped when values are not promoted

`{ promoteValues: false }` keeps every number as its BSON type, so a 64-bit
amount does not come back a double. It applies to everything the read
returns, a pipeline's own output included: on 2026-12-21 a `$count` read
with it answered `Int32 { value: 1 }`, not `1`, and two contract cases
failed on it.

Rules:

- Read stored documents with `promoteValues: false` (the switch scripts'
  `AS_STORED`) only where they are written back or kept as stored.
- Leave it off a read whose output is a figure for the reader: a `$count`,
  a `$group` sum, `countDocuments`.
