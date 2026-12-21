# A `file:` dependency is a copy

`stripe-webhook` depends on `packages/data-models` with `file:`, so pnpm
copies the package into its `node_modules`. On 2026-12-21 the collections
were renamed in the package, and the webhook's contract specs went on reading
the old names until the copy was refreshed. Nothing said so: its type check
passed against the old copy as well.

Rules:

- After changing `packages/data-models`, run
  `(cd stripe-webhook && pnpm install --frozen-lockfile)` before testing the
  webhook.
- A webhook spec that disagrees with the app about a name or a field is a
  stale copy until shown otherwise.
