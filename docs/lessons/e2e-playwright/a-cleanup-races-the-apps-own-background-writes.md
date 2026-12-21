# A cleanup races the app's own background writes

A server action answers before its work is done. Saving a video schedules
the artist sync, the probe and the enrichment in `after()`, and the fake
enrichment waits 4 seconds before it writes its suggestions. A spec that
saves and then cleans up is deleting rows while the app still writes them.

`deleteVideoCascade` removed the suggestions, then the links, then the
video. On 2026-12-20 a suggestion landed between the first step and the
last in `admin-video-editorial.spec.ts`. The Prisma client of the time refused the video delete
("would violate the required relation"), the `afterAll` stopped there, and
two archived videos stayed behind. They were newer than the seeded archived
video, so they pushed it off the first page of the admin list and
`admin-videos-list.spec.ts` failed too. Main went red and two merged PRs did
not deploy.

The same race had been met twice before, with the artist link, and each
time one spec was made to wait for that link. The next background write
found the same gap.

Rules:

- Fix the shared helper, not the spec that failed. Delete the parent first,
  then its children: no late child can block that order. `purge` of
  `e2e-database.ts` does so for every relation the schema package names.
- `purge` finds the children through the parent, so a second one finds none
  once the parent is gone. `deleteVideoCascade` therefore also removes them
  by the video's id.
- A child written after the cleanup stays behind. Where that matters (a spec
  that also deletes the artist), wait for the write before cleaning up.
- Two failures in one run, one of them on a row the other spec should have
  deleted, are one failure. Read the failed page's snapshot for rows with
  another spec's stamp. See also
  [`spec-rows-must-not-outrank-seed-rows.md`](spec-rows-must-not-outrank-seed-rows.md).
