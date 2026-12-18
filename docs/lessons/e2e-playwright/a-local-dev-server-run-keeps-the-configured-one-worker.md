# A local dev-server run keeps the configured one worker

`playwright.config.ts` sets `workers: IS_CI ? '50%' : 1`. A local run goes
against `next dev`, which compiles each route the first time it is asked
for, and the config gives it one browser at a time. CI gets several
workers because it runs the production build.

## What happened

On 2026-12-18 the whole suite was run locally to verify a Next.js upgrade
(16.4.3 → 16.5.3), with `--workers=4` to save time. 503 tests passed and 8
failed: six in the admin video specs (`admin-video-draft-upload`,
`admin-video-artist-review`, `admin-videos-list`), plus
`admin-video-form`'s producers combobox and one `free-digital-downloads`
test. The edit page stayed on "Loading video…", the upload never reached
its draft, and the list specs then counted a video too many.

It looked like the upgrade. It was the flag:

- The five files, run again with four workers on the release before the
  upgrade, failed the same six tests.
- `admin-video-draft-upload.spec.ts` passed on the new release with one
  worker.
- The whole suite with the config's own settings passed: 511 of 511.

Why those specs do not survive four browsers on the dev server was not
investigated. CI runs them on the production build with several workers
and passes.

## Rules

- To verify a change, run the local suite with the config's settings: no
  `--workers`. 511 tests took 13 minutes.
- More workers belong on a local production build:
  [`reproduce-on-a-local-production-build.md`](reproduce-on-a-local-production-build.md).
- A failure from a run with flags the config does not use says nothing
  about the change until the same files, with the same flags, have run on
  the base. Do that before reading traces.
