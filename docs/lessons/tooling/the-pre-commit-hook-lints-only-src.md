# The pre-commit hook lints only `src/`

`lint-staged` (root `package.json`) runs `oxlint` on staged files that
match `src/**/*.{ts,tsx}`, from the repository root. A file under a
Lambda package (`stripe-webhook/src/…`), under `scripts/`, or under
`packages/` matches nothing, so the hook prints
`lint-staged could not find any staged files matching configured tasks`
and the commit goes through unlinted. `pnpm run lint` lints the whole
repository, and it is the pre-push hook and CI that run it.

On 2026-12-25 a case added to `stripe-webhook/src/bundle.spec.ts` read a
file whose name was built at run time. `security/detect-non-literal-fs-filename`
warns on that, and a warning fails the gate (`--max-warnings 0`). The
file had been linted by hand before the case was added and not after, the
hook said nothing, and the commit was made. The full gate found it one
commit later, and the fix had to be a commit of its own.

## Rules

- Before committing a file outside `src/`, lint it yourself:
  `pnpm exec oxlint --max-warnings 0 <files>`. Do it after the last edit,
  not after the first draft.
- Read the hook's output. "Could not find any staged files" means nothing
  was linted, not that nothing was wrong.
- A spec that needs to know what a tool produced asks the tool's own
  interface for it (here esbuild's `build` and its `metafile`) before it
  writes a file and reads it back.
