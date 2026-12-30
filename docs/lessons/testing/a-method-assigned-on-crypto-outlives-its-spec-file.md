# A method assigned on `crypto` outlives its spec file

The unit suite runs in the `vmThreads` pool. Each spec file gets its own VM
context: its own module graph and its own global object. That reads as
"nothing leaks between files". One thing does. `crypto` is Node's single
webcrypto object, and every context of a worker is handed the same one
(happy-dom does the same: its window's `crypto` is that object). What a
test leaves on it is there for every spec file the worker runs next.

`isolate: true` in `vitest.config.ts` does not change this. Vitest turns
`isolate` off for the VM pools; the VM context is all the isolation there
is.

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

Run the leaking file and the failing file in one worker, in that order:

```sh
pnpm exec vitest run \
  src/components/forms/fields/use-cover-art-upload.spec.ts \
  src/components/community/use-attachment-uploads.spec.ts \
  --maxWorkers=1 --no-file-parallelism --no-cache
```

It failed every time before the fix and passes after it. `--no-cache` is
what fixes the order: with cached results the sequencer runs the files
that failed last time first and then goes by their last duration, and the
pair ran the other way round, which passes and proves nothing. Without a
cache it runs the larger file first.

## The fix

The methods of `crypto` live on its prototype. An assignment, or a
`vi.spyOn` nobody restores, puts an own property on the object in front of
the real method; deleting that property brings the real one back.
`setupTests.ts` now does that after every test
(`src/test-utils/shared-crypto.ts`), the same way it puts `process.env`
back, and `src/test-utils/shared-crypto.spec.ts` proves it for both
forms.

The two specs also stopped assigning. They use a spy and restore it:

```ts
uuidSpy = vi.spyOn(globalThis.crypto, 'randomUUID').mockImplementation(randomUUID);
// afterEach
uuidSpy.mockRestore();
```

## Rules

- Replace a method of a shared built-in with `vi.spyOn` and restore it in
  `afterEach`. The cleanup in `setupTests.ts` is the net under that, not a
  reason to assign.
- `clearMocks: true` clears calls. It restores nothing, and neither
  `restoreMocks` nor `unstubGlobals` is set: a spy stays until something
  restores it.
- `vi.stubGlobal('crypto', …)` is a different thing. It replaces the
  file's own global, which goes away with the file.
- A spec that fails in a full run and passes alone is order-dependent
  until shown otherwise. Find what another file left behind before
  suspecting timing, and prove it with the two files in one worker.
- Only `crypto` is netted. Under
  happy-dom each file's window has its own `URL` class, so a static
  method assigned on it (`URL.createObjectURL = …`) goes away with the
  file. That was not checked for specs in the node environment.
  `HTMLElement.prototype` is not like `URL`: it is shared as `crypto`
  is, and it has failed a run too
  ([a stub on an element prototype outlives its spec file](a-stub-on-an-element-prototype-outlives-its-spec-file.md)).
  Nothing nets it.
