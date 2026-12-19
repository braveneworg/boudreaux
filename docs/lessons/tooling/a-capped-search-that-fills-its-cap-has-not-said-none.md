# A capped search that fills its cap has not said "none"

`git grep` prints its matches in path order. A search that is cut with
`| head -10` shows the first ten paths, and `scripts/` sorts before `src/`.

## What happened (2026-12-19)

Before fixing how the message board reports a page that is older than the
deploy, a search asked whether the app already handled that case:

```bash
git grep -n -E "isUnrecognizedActionError|UnrecognizedActionError|deployment" \
  -- src e2e scripts docs/lessons | cut -c1-170 | head -10
```

`deployment` matched ten lines of `scripts/README.md`, the cap was full, and
the output held nothing from `src`. That read as "the app has no handling",
and a new helper was designed on that reading. The app had one all along:
`src/lib/utils/stale-server-action.ts` and
`src/components/stale-page-toast.ts`, used by the query client and two
upload utilities. A research agent's report named the file, which is the
only reason a duplicate was not written.

## Rules

- A search that answers "does this exist?" is run without a cap, or with a
  count beside it (`| wc -l`, or `git grep -c`). Output that ends exactly
  at the cap has been cut.
- Ask one question per search. A loose word (`deployment`) beside the
  precise ones filled the cap with noise. Search the precise names first,
  and the directory the answer would live in first (`-- src`).
- "Reuse before you create" (root `AGENTS.md`) needs a search that could
  have found the thing. Before writing a helper, name the search that came
  back empty and check it was not cut.
