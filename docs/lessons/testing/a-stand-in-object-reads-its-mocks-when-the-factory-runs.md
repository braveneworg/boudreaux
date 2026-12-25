# A stand-in object reads its mocks when the factory runs

A `vi.mock` factory runs when the module it stands in for is first
imported. A spec that imports the code under test at its top does that
before any `const` in the spec's own body is assigned, because imports
run first.

A stand-in written as a class can hide this. Its fields are assigned when
the class is built, and a route that builds it inside a request does so
long after the spec's mocks exist:

```ts
const mockFindAllByRelease = vi.fn();

vi.mock('@/lib/repositories/release-digital-format-repository', () => ({
  ReleaseDigitalFormatRepository: class {
    findAllByRelease = mockFindAllByRelease; // read at `new`
  },
}));
```

On 2026-12-25 the digital format repository stopped being a class
(ADR-0037, stage 5), so its callers no longer build one, and four specs'
stand-ins became objects. An object's entries are read when the factory
runs. In `digital-formats/route.spec.ts`, which declares its mocks as
plain constants and imports the route at the top, the suite failed to
load:

```
ReferenceError: Cannot access 'mockFindByReleaseAndFormat' before initialization
```

The other three were fine, each for its own reason: one keeps its mocks
in `vi.hoisted`, one already called its mock from an arrow, and one
imports the code under test with `await import` below the constants.

The run's last lines read `Test Files  1 failed | 12 passed (13)` over
`Tests  166 passed (166)`. A suite that fails to load fails no test, so
the tests line was all green, ten cases short.

Rules:

- Before a stand-in changes from a class to an object, look at how the
  spec declares the mocks it names and how it imports the code under test.
  - Mocks in `vi.hoisted`: name them in the object.
  - Plain constants and an import at the top: have each entry call its
    mock, `(...args: unknown[]) => mockFindAllByRelease(...args)`, or move
    the mocks into `vi.hoisted`.
  - An `await import` below the constants: name them.
- Read the `Test Files` line of a run as well as the `Tests` line, and
  compare the number of tests with the run before the change.
