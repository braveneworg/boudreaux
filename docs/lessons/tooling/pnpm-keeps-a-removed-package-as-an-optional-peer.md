# pnpm keeps a removed package that is somebody's optional peer

On 2026-12-21 Prisma was removed from `package.json`, and `pnpm install`
left all of it in the lockfile. better-auth names `@prisma/client` as an
optional peer. pnpm fills an optional peer with a version the lockfile
already lists, so the old entry kept itself alive, and `--fix-lockfile` put
it back after a first try at editing it out.

Rules:

- After removing a package, search the lockfile for it. Its absence from
  `package.json` proves nothing.
- If an optional peer holds it, take the peer out of that package's entry in
  the lockfile together with every entry only it reached. Then run
  `pnpm install` and `pnpm install --frozen-lockfile`: both must leave the
  lockfile as it is.
- There are three lockfiles. Check each.
