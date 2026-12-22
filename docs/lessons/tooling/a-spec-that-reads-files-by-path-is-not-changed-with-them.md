# A spec that reads files by path is not run when they change

The pre-commit hook runs `vitest --changed`: the specs that import a
changed file. A guard spec that reads other files as text, by path
(`vitest.config.spec.ts` reads every shell spec to find a child process),
imports none of them, so it is not among those. On 2026-12-21 a spec's
harness moved to a module of its own; the commit passed its hook, and the
guard failed only in the next full run.

Rules:

- After moving code between files, or changing a file another spec reads
  by path, run the full unit suite (`pnpm run test:run`) before pushing,
  not only the hook.
