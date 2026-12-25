# A hook is not chosen by a value

The first `useBoardAction` (`src/components/board/use-board-action.ts`,
2026-12-24) picked the hook that reads again from its entry:

```ts
const useReadAgain = readAgainHook(entry.readsAgain); // one of five hooks
const readAgain = useReadAgain();
```

One of the five called `useQueryClient`, one `useRouter`, one neither. The
reason was the specs: a control whose action reads only the page needed no
query client in its spec, and one that reads only the board needed no
router. It passed lint, since `rules-of-hooks` reads names and not values,
and it worked, because every caller passes the same entry on every render.
Nothing held it to that but a sentence in the JSDoc. Both lenses of the
code review named it, and one found that the saving was the specs' alone:
the app wraps every page in a `QueryClientProvider` and a router.

## Rules

- A hook calls the same hooks on every render, whatever it is handed. Call
  each hook it may need, and choose what to do with them in plain code: a
  `switch` inside the function the hook returns.
- A rule a linter enforces by reading names is still the rule when the
  code is shaped so the linter cannot see it. "It must stay the same for
  as long as the control is mounted" in a doc comment is the tell.
- A spec that fakes `next/navigation` with `useSearchParams` alone breaks
  the day a component it renders asks for the router. Give the fake
  `useRouter` too; thirteen board specs needed it, or a query client, when
  the choice was taken out.
- Do not shape production code to spare a spec a wrapper.
