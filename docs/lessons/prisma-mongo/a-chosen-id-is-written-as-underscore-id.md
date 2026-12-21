# A chosen id is written as `_id`

**Rule:** a create that may be given an id maps it: `{ ...fields, _id: id }`.
Every create moved to Mongoose has a case that passes an id, if its input
type has one.

Prisma takes `data.id` and stores it as `_id`. Mongoose gives every schema an
`id` getter, so a document built with `id` passes `strict: 'throw'`, drops
the value and is stored under a new `_id`. Nothing fails at the write.

**What happened (2026-12-20, #978):** the release create passed its data
through as it was. An upload picks the release's id first and stores the
files under it, so the release would have been saved under another id and
its formats refused as belonging to no release. Every spec was green: none
passed an `id`. The review found it.

`defineModel` now sets `id: false`, which removes the getter, so a write that
names `id` is refused. `ReleaseRepository.create` and `VideoRepository.create`
take a chosen id, and both map it.
