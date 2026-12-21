# A local standalone build carries the `.env` file

`next build` copies the project's `.env` into `.next/standalone`, and the
server loads it from there. A worktree's `.env` holds live values (root
`AGENTS.md`). On 2026-12-21 the production image was built locally from such
a build, the way CI packages one, to prove it starts without Prisma. The
container held `/app/.env`. `DATABASE_URL` was passed in and pointed at the
Docker Mongo, but every key not passed came from the file: the health route
reported the live Redis as connected. The image and the container were
deleted.

Rules:

- Never put a local `.next/standalone` into an image, an archive or
  anything that leaves the machine. CI builds without env files; reproduce
  an image from a build made with `env -i` in a clean copy holding no
  `.env*`, and check for `.next/standalone/.env*` before packaging.
- A server started from a local build fills every key it was not given from
  that file, as the dev server does from the project's. Give it, as `''` if
  nothing else, every key whose live value must not be used
  (`playwright.config.ts` does this for the E2E server).
- The builder stage of the `Dockerfile` has no pnpm, so a build without the
  CI archive fails with `pnpm: not found`.
