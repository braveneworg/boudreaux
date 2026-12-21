# The E2E DB is seeded by e2e/helpers, not by `pnpm run seed`

`scripts/seed/` seeds the DEV database; the Playwright suite seeds its
isolated Mongo through `e2e/helpers/seed-test-db.ts` (invoked from
`e2e/global-setup.ts`). A change made only in `scripts/seed/development.ts`
has ZERO effect on E2E runs — a 2026-08 plan shipped exactly that trap and
the spec would have gone red against an unseeded field.

The videos are the one part both store. They come from
`scripts/seed/video-rows.ts`, so a change there reaches both databases, and
every E2E spec that pins a video's title, order or count. Until 2026-12-21
each seed held its own copy, kept equal by hand.
