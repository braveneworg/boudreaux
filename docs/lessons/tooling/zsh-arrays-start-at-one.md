# zsh arrays start at one

In zsh, `${F[1]}` is the first element of an array and `${F[0]}` is empty.
Bash counts from zero. The offset slice `${F[@]:1}` still counts from zero
in both.

## What happened (2026-12-20)

Checking a new purchase filter on the Mongoose switch branch, a command
kept three paths in an array and named them by index:

```zsh
F=(purchase-where.ts purchase-where.spec.ts purchase-where.contract.spec.ts)
pnpm exec vitest run ${F[1]}   # meant the unit spec, ran the source file
cp ${F[0]} backup              # empty: "missing destination file operand"
```

The unit run tested the source file, which has no tests, so it printed no
count at all, and the contract run got the unit spec. Only the failing `cp`
showed that something was wrong. Had the copy worked, a mutant would have
been written to the wrong file and "restored" from the wrong backup.

## Rules

- Name each path you refer to on its own (`SRC=…; UNIT=…; CON=…`) and keep
  arrays for passing a whole list (`"${F[@]}"`).
- When a run prints no test count, nothing was tested. Read it as a failure.
