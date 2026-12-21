# An absent required field reads as its fixed default

**Rule:** when a reader replaces Prisma's, compare it with Prisma on
documents that lack each defaulted field, not only on freshly written ones.

A document written before the schema gained a field does not hold it. For a
required field with a fixed default (`position @default(0)`) Prisma reads
that default. For an optional one (`role String? @default("user")`) it reads
`null`, and for a required `@default(now())` it fails the read.

**What happened (2026-12-20, #978):** `toRow` read every absent field as
`null`, so a credit stored before `position` existed came back with a `null`
where its type says `number`. 21 models had the gap. The row contract missed
it because its seeder stores every default; the credit-position contract
caught it when the release repository moved to Mongoose.

`stored-rows.contract.spec.ts` now also reads every model with no defaulted
field stored, on both libraries.
