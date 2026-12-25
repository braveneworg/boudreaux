# clearMocks empties the calls a module made as it was imported

`vitest.config.ts` sets `clearMocks: true`, and Vitest clears every mock's
calls before each test, the first one included. A call that a module makes
as it is imported, at the top of a spec file or of a script the spec
imports, is made before any test starts. No test ever sees it.

On 2026-12-24 the stand-in for `dotenv` went into `setupTests.ts` with a
comment, and a rule in its lesson, saying that a spec could assert on what
a script had asked of it by reading the stand-in's calls. No case had done
it. Both reviewers read the runner and said the calls would be empty, and
a probe agreed: a call made as the spec file loaded showed `0` calls
inside the test, and a script imported inside the test left its one call.

## Rules

- To assert on a call a module makes as it is imported, import the module
  inside the test: `vi.resetModules()`, then `await import('./the-module')`,
  then the assertion. A mock made by a `vi.mock` factory is the same
  function after `vi.resetModules()`, so the spec's own import of it still
  reads the calls.
- A sentence that says a spec can do something is a claim about a run. Run
  it once, in a throwaway case if no real spec needs it yet, before it goes
  into a comment or a lesson.

See [clearMocks clears calls and restores nothing](a-method-assigned-on-crypto-outlives-its-spec-file.md).
