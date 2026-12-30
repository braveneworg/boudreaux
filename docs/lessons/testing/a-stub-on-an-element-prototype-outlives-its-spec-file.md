# A stub on an element prototype outlives its spec file

[A method assigned on `crypto` outlives its spec file](a-method-assigned-on-crypto-outlives-its-spec-file.md)
says that one object is shared by every spec file a `vmThreads` worker
runs. `crypto` is not the only one. Under happy-dom,
`HTMLElement.prototype` is the same object in every file of a worker too.
A method put on it with `Object.defineProperty`, or by assignment, is
there for every spec file the worker runs next.

## What failed

On 2026-12-29 the first CI run of PR #1062 failed one case, which the
branch had added to `board-topic-category.spec.tsx`, in
`Unit Tests (Shard 1/2)`:

```text
board-topic-category.spec.tsx > the categories a new topic may have >
  are all listed in the end, and the end is watched no longer
AssertionError: expected 1 to be +0        (line 142)
```

The spec stands in for `IntersectionObserver` and counts the watchers
that are still observing. One was left that the list had not made.

`bio-figure-node-view.spec.tsx` had this in its `beforeEach`, and nothing
that put it back. `use-resizable-text-box.spec.tsx` had the same lines:

```ts
Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', {
  configurable: true,
  value: () => ({ width: 100, height: 100 /* … */ }),
});
```

happy-dom has no layout, and every element's rect is zeros. With zeros,
`@floating-ui/dom` (under every Radix popover) gives up before it makes
the `IntersectionObserver` that follows its anchor. After either of those
two files, every HTML element in the worker measured 100 by 100. The popover of the
category field then watched its button, and that watcher was the one left
over.

The job's log shows `bio-figure-node-view.spec.tsx` finishing before the
category spec. Which files share a worker changes from run to run and from
machine to machine, so the full shard passed on the machine that wrote the
branch.

## How it was proved

The leaking file and the failing file in one worker, in that order:

```sh
pnpm exec vitest run \
  src/components/ui/bio-figure-node-view.spec.tsx \
  src/components/board/board-topic-category.spec.tsx \
  --maxWorkers=1 --no-file-parallelism --no-cache
```

It failed with CI's message before the fix and passes after it.
`use-resizable-text-box.spec.tsx` is smaller than the category spec and
so runs second in such a pair. A one-case probe spec was run after each
of the two files instead: a new `div` measured 100 wide before the fix
and 0 after it.

## What it cost

The crypto lesson was read at the start of the work, and its rule was not
followed: "A spec that fails in a full run and passes alone is
order-dependent until shown otherwise." The spec was instead replayed
hundreds of times, alone and as the whole shard, on macOS and in Linux
containers, with timers delayed and the processor throttled, on the
theory that a slow runner had lost a race. Every replay passed, because
none of them put the leaking file in front of the spec in one worker. The
cause was found in minutes once the specs that patch an element prototype
were listed and the first of them was run in front of the failing one.

## The fix

The two specs use a spy, and take it off after each test:

```ts
vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect);
// afterEach
vi.restoreAllMocks();
```

What takes the stand-in off between files is the spy. In the review, a
copy of the spec with the spy and no `afterEach` left a new `div` at 0
for the next file, as the file-level spies of
`src/test-utils/board-scroll-harness.tsx` do. Nothing takes off a
property that `Object.defineProperty` or an assignment put there. The
`afterEach` is the crypto lesson's rule, and keeps one test's stand-in
from the next test of the file.

Nothing in `setupTests.ts` nets this, as it does for `crypto`, and no
spec fails when a spec file does it again: the proof is the command
above.

## Rules

- A stand-in on a DOM prototype is a `vi.spyOn`, restored in `afterEach`.
  Never `Object.defineProperty` or an assignment on the prototype:
  nothing takes those off.
- When a spec fails in CI and passes alone, the first step is the list of
  files that finished before it in the job's log, and among them the ones
  that change a shared object:

  ```sh
  grep -rnE "defineProperty\(\s*(Element|Node|HTML[A-Za-z]*)\.prototype|(Element|Node|HTML[A-Za-z]*)\.prototype\.[A-Za-z]+ =[^=]" \
    src --include='*.spec.ts' --include='*.spec.tsx'
  ```

  Run each one in front of the failing file in one worker. Replays of the
  failing file alone come after that, not before.

- A stand-in that counts every `IntersectionObserver` counts the ones a
  library makes as well. With real sizes, floating-ui makes one for each
  open popover.
- Still left on `HTMLElement.prototype` by a spec, and seen from the next
  file: `setPointerCapture` and `releasePointerCapture`
  (`banner-carousel.spec.tsx`, `bio-figure-node-view.spec.tsx`) and
  `hasPointerCapture` (`bio-figure-node-view.spec.tsx`), each assigned a
  `vi.fn()`. happy-dom has all three, so a spec that runs after one of
  those files gets a method that does nothing where happy-dom's own would
  have run. No run has failed for it.
