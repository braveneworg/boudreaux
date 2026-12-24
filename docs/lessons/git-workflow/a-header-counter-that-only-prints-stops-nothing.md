# A header counter that only prints stops nothing

[The commitlint header limit](commitlint-full-header-limit.md) says to
count every header before the commit and to treat a count over 50 as a
stop. On 2026-12-24 the count and the commit were one command:

```bash
count.sh "refactor(board): ♻️ the composer runs its four once" && git commit -F - <<'EOF'
```

The counter printed `51` and exited `0`, as a script that only prints
does, so `&&` let the commit run. commitlint refused it, which is the hook
doing its work and not a reason to rely on it: nobody was reading the
number, because the next thing on the line had already started.

## Rules

- A check that is chained in front of the thing it guards has to fail to
  stop it. Make the counter exit non-zero over the cap:

  ```bash
  python3 -c "import sys,unicodedata;h=sys.argv[1];n=sum(2 if unicodedata.category(c)=='So' else 0 if c=='️' or unicodedata.category(c)=='Mn' else 1 for c in h);print(n, h);sys.exit(1 if n>50 else 0)" "$1"
  ```

- A refused commit keeps its index
  ([a refused commit keeps its index](a-refused-commit-keeps-its-index.md)):
  count the shorter header and commit again, without staging again.
