# A passing gate log is read for what it says, not only for its counts

On 2026-12-24 the unit specs' database address was moved out of
`vitest.config.ts` into a small module the config imported, to keep the
config's line count down. The gate ran with a log per step, as
[log the gate and leave the tree alone](log-the-gate-and-leave-the-tree-alone.md)
says, and the unit log was read with
`grep -E '^ FAIL|Tests  |Test Files  '`: 1228 files passed. The change
was committed.

The top of that log held a warning the run before it did not have:

```
(!) Your Vite config uses features that are unsupported by
`configLoader: 'native'` […]
  - import "./vitest.unit-env" without a file extension (vitest.config.ts:11:26)
```

Every Vitest start would have printed it from then on: each local run,
the pre-commit hook and CI. It was seen in the hook's output for that
commit, which shows the whole of a short run. Nothing was pushed, so the
commit was taken back with `git reset --soft HEAD~1` and the address put
back in the config.

Rules:

- A grep for the counts answers "did it pass". After a change to a config
  file, or to anything a tool loads as it starts, also read the lines the
  tool printed before its first test, and compare them with the run
  before the change:

  ```bash
  grep -c -E '^\(!\)|[Ww]arning|[Dd]eprecat' "$L/gate-unit.log"
  ```

  A count that went up is a finding, whatever the exit code.

- A config file that imports a module of the repo's own is a new thing
  for the config's loader. Run one spec and read the whole output before
  the full gate.
