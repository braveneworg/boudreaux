# A lookup by a variable key fails the lint gate

`security/detect-object-injection` (`.oxlintrc.json`) warns on any
`object[variable]`, and `pnpm run lint` runs with `--max-warnings 0`, so
the warning fails the gate. It does not matter that the key is typed as a
union of the object's own keys.

On 2026-12-24 the first three drafts of the board's run of an action
(`src/components/board/use-board-action.ts`) each looked something up by
name: the entry by the action's name (`BOARD_ACTIONS[name]`), the way to
read again by what is read (`READ_AGAIN[readsAgain]`), and a spec's row by
its label. Each passed the typecheck and the specs and failed lint, after
the interface around it had been written.

## Rules

- Decide how a table is read before designing the interface that reads
  it. Here the choices are a `switch` over the union, a `Map` and its
  `.get`, a property named in the source (`entries.kick`), or iterating
  the table (`it.each(rows)`, `Object.entries`). `object[variable]` is not
  one of them.
- Prefer handing over the value to handing over its name. The run takes
  the entry (`useBoardAction(BOARD_ACTIONS.kick)`), so nothing is looked
  up, and the entry's own type gives the input and the answer theirs
  without an assertion. A name would have needed the lookup and a cast.
- Never quiet the rule inline
  ([scope a lint rule, never disable inline](scope-a-lint-rule-never-disable-inline.md)).
- Run `pnpm run lint` on a new module before building on its interface,
  not at the first gate.
