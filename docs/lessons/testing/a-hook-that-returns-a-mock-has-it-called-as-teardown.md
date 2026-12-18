# A `beforeEach` that returns a mock has the mock called as its teardown

Vitest treats a function returned from `beforeEach` as that hook's cleanup
and calls it after the test. `mockReset()`, `mockClear()` and
`mockRestore()` all return the mock itself, and a mock is a function. So
the one-line form

```ts
beforeEach(() => pushState.mockReset());
```

returns the spy, and Vitest calls the spy, with no `this` and no arguments,
after every test.

For a plain `vi.fn()` that is one stray call nobody sees: the next
`beforeEach` resets it. For a `vi.spyOn` whose reset restores the original,
the original runs for real. Writing `board-main-header.spec.tsx`
(2026-12-17), the spy was on `globalThis.history.pushState`; the teardown
ran happy-dom's real `pushState` unbound and every test in the file failed
with

```
TypeError: Cannot read properties of undefined (reading '#browserFrame')
 ❯ pushState node_modules/.../happy-dom/src/history/History.ts
```

The stack has one frame and names no test line, because no test called it.
`use-board-location.spec.tsx` used the same spy and passed only because its
hook had a block body. Twelve of my specs on the branch had the one-line
form on a `vi.fn()`.

- Give a hook that resets a mock a block body, so it returns nothing:

  ```ts
  beforeEach(() => {
    pushState.mockReset();
  });
  ```

- The same holds for `afterEach`, `beforeAll` and `afterAll`, and for any
  expression that returns a function.
- When every test in a file fails with a one-frame stack inside a library
  that no test line reaches, look at what the hooks return before looking
  at the code under test.
