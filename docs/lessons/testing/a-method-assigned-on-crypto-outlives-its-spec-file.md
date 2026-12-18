# A method assigned on `crypto` outlives its spec file

The unit suite runs in the `vmThreads` pool with `isolate: true`. Each spec
file gets its own module graph and its own global object, which reads as
"nothing leaks between files". One thing does: `crypto` is a single object
of the worker, shared by every spec file that worker runs. Assigning to one
of its methods changes it for all the files that come after.

## What failed

On 2026-12-18 one full run failed
`use-attachment-uploads.spec.ts › leaves the other files alone when one of
them fails`: two files were added, and both rows showed the second file's
error. The spec passed alone, three times out of three.

The hook names each row with `crypto.randomUUID()` and patches a row by
that name. `use-cover-art-upload.spec.ts` had this in its `beforeEach`, and
nothing that put it back:

```ts
globalThis.crypto.randomUUID = randomUUID; // always '11111111-…'
```

When the worker ran that file first, every later file in the worker got
the same id from every call. Two rows with one name are one row to
`patch`. Which files share a worker changes from run to run, so the
failure came and went. `use-playlist-creator.spec.ts` assigned a counter
the same way; its ids were distinct, so nothing failed, but it leaked too.

It was not the dependency upgrade under test at the time: the same two
files in the same order fail on the version before it.

## How it was proved

Run the leaking file and the failing file in one worker, largest first, so
the order is fixed:

```sh
pnpm exec vitest run \
  src/app/components/forms/fields/use-cover-art-upload.spec.ts \
  src/app/components/community/use-attachment-uploads.spec.ts \
  --maxWorkers=1 --no-file-parallelism --no-cache
```

It failed every time before the fix and passes after it. Without
`--no-cache` vitest orders files by their last duration and the pair ran
the other way round, which passes and proves nothing.

## The fix

A spy, restored after each test:

```ts
uuidSpy = vi.spyOn(globalThis.crypto, 'randomUUID').mockImplementation(randomUUID);
// afterEach
uuidSpy.mockRestore();
```

`scripts/check-spec-shared-crypto.spec.ts` fails the suite when a spec
file assigns to a method of `crypto`.

## Rules

- Never assign to a method of a shared built-in in a spec
  (`crypto.x = …`). Use `vi.spyOn(...)` and restore it, or `vi.stubGlobal`
  with `vi.unstubAllGlobals()`.
- `clearMocks: true` clears calls. It restores nothing.
- A spec that fails in a full run and passes alone is order-dependent
  until shown otherwise. Find what another file left behind before
  suspecting timing, and prove it with the two files in one worker.
- The same holds for any object the worker shares, such as static methods
  assigned on `URL`. Only `crypto` is guarded today, because only it has
  failed a run.
