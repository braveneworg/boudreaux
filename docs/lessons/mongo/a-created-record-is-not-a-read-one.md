# A created record is not yet a read one

**Rule:** a contract spec compares what `create` answers, field by field,
with what a read answers next. It gives the model's decimals a fraction and
its JSON an empty object.

`lean()` answers what the driver read back: plain numbers. `create` answers
the document Mongoose built for the write, which holds what each value was
cast to: a `Long`, a `Double`. `toRow` turns both into the same row, but only
for the types it knows. Mongoose also shapes a new document on its way in,
where an update is sent as it was given.

**What happened (2026-12-20, #980):**

- A new video answered its poster times as the driver's `Double` objects.
  `toRow` unwrapped `Long` only, and every read of the same video was right.
- A new suggestion lost each empty object inside its JSON sources, because
  Mongoose drops those by default (`minimize`). The probe data, stored by an
  update, kept its own. `defineModel` now turns `minimize` off.

Both were in shared code that earlier groups already used, and no unit spec
could see either: the fakes answer whatever they are given.
