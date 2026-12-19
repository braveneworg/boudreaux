# Deleting a module that reads the environment fails the drift spec

`scripts/ci/runtime-config-drift.spec.ts` checks the environment manifest
(`src/lib/config/env-manifest.ts`) against the code in both directions:
every name the code reads is in the manifest, and every name in the
manifest is read by some file. Deleting the last file that reads a name
leaves the manifest listing a name nothing reads, and the spec fails with
the orphaned names.

On 2026-12-18, removing the live chat, `src/lib/utils/pusher-client.ts`
was deleted with the chat's screens while the manifest still listed
`NEXT_PUBLIC_PUSHER_KEY` and `NEXT_PUBLIC_PUSHER_CLUSTER`. The commit was
checked with the specs under `src/app`, `src/hooks` and two files of
`src/lib`; the pre-commit hook's `vitest --changed` did not select the
drift spec, which reads the tree with `fs` and imports none of the files
that changed. The failure showed two commits later, when the specs under
`scripts/` were run for another reason:

```
has no manifest name the code never reads
expected [ 'NEXT_PUBLIC_PUSHER_CLUSTER', 'NEXT_PUBLIC_PUSHER_KEY' ] to deeply equal []
```

The commit had not been pushed, so the helper was put back into it and
removed later in the commit that removes its settings.

Rules:

- A module that reads `process.env` is deleted in the same commit as the
  manifest entries only it read, and the Dockerfile, compose and workflow
  lines that pass them. Find them first:
  `git grep -n "process.env" -- <the files to delete>`.
- After deleting or moving source files, run the specs under `scripts/`
  before committing (`pnpm exec vitest run scripts`). They read the whole
  tree and are not selected by `vitest --changed`: the server action gate
  list, the database ask rules and the config drift checks all live there.
- A green pre-commit hook says the changed files' own specs pass. It says
  nothing about a spec that scans the repository.
