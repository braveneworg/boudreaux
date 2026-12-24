# A union of type verdicts accepts `true`

On 2026-12-24 the release and purchase repositories were declared through
`repository()` (ADR-0037), and a throwaway file checked that every method
kept its type. It asked `Same<Old[K], New[K]>` for each method and
collected the answers:

```ts
type EachSame<A, B> = {
  [K in keyof A]: K extends keyof B ? Same<A[K], B[K]> : false;
}[keyof A];

const releaseTypes: EachSame<OldMethods, NewMethods> = true;
```

One method that differs makes the union `true | false`. That is `boolean`,
and `true` is assignable to it, so the line compiles whether the types
agree or not. The file had two control lines, each with a difference put
in by hand and meant to fail. The first run reported one error where two
were due, and that is what showed it.

Rules:

- A verdict over many keys is compared, not assigned to:
  `const releaseTypes: Same<EachSame<A, B>, true> = true`. One `false` in
  the union then fails the line.
- A compile-time case gets a control: the same line with a known
  difference, which must fail. Count the errors of the first run against
  the controls before reading the other lines as passed.
- The same holds for the typed constants a spec keeps
  (`src/lib/repositories/_internal/repository.spec.ts`): a constant typed
  with a union of verdicts proves nothing.
