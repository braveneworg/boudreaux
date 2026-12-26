# Two dev servers need two build folders

On 2026-12-26 the board said "Your attachment could not be read." to its
owner after a refresh. Nothing was wrong with attachments. Their `next dev`
on port 3000 answered 404, as an HTML page, for route handlers that exist.

A local E2E run had been started in the same worktree. It ran a second
`next dev` on port 3099, and both wrote to `.next/dev`. Next.js guards that
folder with a lock file, but the run's command removed the lock first.

`playwright.config.ts` now names a folder of its own, `.next/e2e`, in
`E2E_DIST_DIR`, and `next.config.ts` builds there when it is set. Next.js adds
a build folder's types to the tsconfig it is given, so that server gets
`tsconfig.e2e.json` and the tracked `tsconfig.json` stays as it is. CI sets no
folder: it serves a finished build.

Rules:

- An HTML 404 from an API route whose file is there means the server's build
  folder was changed under it. Look for a second server before reading the
  feature's code: `.next/dev/lock` names the process and port that own it.
- Do not remove another process's lock to get a server started. Give the
  server a folder of its own.
