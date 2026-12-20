# A refused delete leaves nothing behind, and `deleteMany` follows the rules

MongoDB enforces no delete rule, so Prisma applies them itself, and its
documentation does not say how far that goes. Probed on Docker Mongo on
2026-12-20 with Prisma 6.19.3, reading the commands it sent:

- **`deleteMany` applies the rules** exactly as `delete` does: it cascades,
  sets null, and refuses. One restricted row refuses the whole call, and the
  rows beside it that nothing points at are kept too.
- **A refused delete leaves nothing behind.** Prisma goes through a model's
  relations one at a time and does not check the restricting ones first.
  Deleting a user who had banned someone had already deleted their playlist,
  or unlinked their download events, when it met the ban. It runs the whole
  call in a transaction of its own, so all of that is undone.
- **Set null stores `null`**. It does not remove the field.
- **A refusal is Prisma's `P2014`**, which reaches callers as a `DataError`
  with the code `VALIDATION`.

Rules:

- A delete written by hand (ADR-0036) runs in a transaction even when it is one
  call today, because the one call was a transaction.
- The driver and raw commands apply none of this: see
  `testing/contract-specs-seed-through-the-driver.md`.
- `delete-rules.contract.spec.ts` holds every relation to its rule. A new
  relation fails it until its rule is written in
  `src/test-utils/contract-db/delete-rules.ts`.
