# Mongoose's update validation takes an object value apart

With `runValidators`, Mongoose flattens what an update sets before it looks
for the schema paths to check. It leaves whole only the types it knows: a
date, an `ObjectId`, a `Decimal128`, a buffer. The driver's `Long` is not
one of them.

The `Int64` type of `packages/data-models` cast to a `Long`. Creating a row
was fine, and so was an update without validation. The first validated one,
in an end-to-end helper on 2026-12-21, failed with
`replyCount.unsigned: Path 'replyCount' is required`. The repositories would
have failed the same way once validation was turned on for them.

- A schema type of ours casts to a primitive where the driver has one. For
  64 bits that is a `bigint`.
- A new schema type gets a contract case that updates a required field of it
  with validation on. A case on an optional field passes either way.
