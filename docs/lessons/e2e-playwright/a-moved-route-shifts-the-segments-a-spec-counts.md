# A moved route shifts the segments a spec counts

A spec that reads an id out of an address by its position in the path keeps
compiling, and keeps waiting on the right address, after the route moves. It
then carries the wrong segment into every later step.

On 2026-12-18 the submissions pages moved from `/community/...` to
`/community/submissions/...`. Every address and every `waitForURL` pattern
in `community-submissions.spec.ts` was updated by search and replace. One
line was not an address:

```ts
submissionId = new URL(ownerPage.url()).pathname.split('/').at(2) ?? '';
```

Under the new address the third segment is `submissions`, not the id. The
test passed five more steps: it attached a photo, published and approved it.
It failed where it first used the id, opening
`/community/submissions?submission=submissions`, with "element(s) not
found" on a dialog. Nothing in the message pointed at the line that was
wrong. The unit suite, typecheck and lint were all green.

Rules:

- When a route moves, grep the E2E tree for what reads an address apart
  from the addresses themselves: `split('/')`, `.at(`, `pathname`, `match(`
  and capture groups. Search and replace on the old address does not find
  them.
- Read an id out of an address by its shape, not its position:
  `/\/([a-f0-9]{24})\/edit$/.exec(pathname)?.[1]`. A move then either still
  matches or fails on that line.
- Run the moved route's E2E spec before the commit that moves it, not at
  the end of the feature. This one was committed unrun, and the failure
  surfaced several commits later among unrelated work.
