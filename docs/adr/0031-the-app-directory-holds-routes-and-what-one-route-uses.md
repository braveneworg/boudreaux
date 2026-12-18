# ADR-0031: The app directory holds routes and what one route uses

- **Status**: Accepted
- **Date**: 2026-12-09

## Context

`src/app` is the App Router's route tree, but it also held
`src/app/components`: 893 files of shared components with no route in them.
`src/lib` and `src/hooks` already sat beside `src/app`, so the shared
components were the one shared folder left inside it.

Two things followed from where it sat:

- **It was imported three ways.** `@/app/components/…` (944 imports),
  `@/components/…` through a dedicated alias, and `@/ui/…` through a second
  alias for the `ui` subfolder, plus 18 relative paths. Finding a
  component's consumers took three searches, and `vi.mock` strings followed
  the same three spellings.
- **Nothing said where a file next to a route could be imported from.**
  `get-public-artist.ts` lived in `artists/[slug]` and was read by the
  releases and videos pages. `admin-nav.tsx` lived in `admin/components` and
  was rendered by the layout in `(approver)/admin/community`, which shares
  the `/admin` URL but is a different folder tree.

Next.js is unopinionated here: its docs say project files can be safely
colocated inside route segments, and equally that they can be kept outside
`app`. Both are in use in this repo, and both stay. What was missing was a
rule for which files go where.

## Decision

**`src/app` holds only routes and the files a single route uses. Anything
shared between routes lives outside it.**

- **Shared components live in `src/components`.** They are imported as
  `@/components/…` and no other way. The general `@/*` → `src/*` alias
  resolves that, so the `@/components/*` and `@/ui/*` alias entries are
  gone from `tsconfig.json` and `vitest.config.ts`. `no-restricted-imports`
  rejects `@/app/components` and `@/ui` with the replacement in its message.
- **A file is "used by a single route" when every production import of it
  comes from inside its owning route folder.** The owner is the nearest
  parent folder that holds a route file (`page`, `layout`, `route` and the
  other App Router file conventions). A route is its folder, not its URL: a
  route group that renders the same URL is a different owner. Imports from
  specs, unit or end-to-end, do not count.
- **A file that fails that test moves out**: to `src/components` if it is a
  component, to `src/lib` or `src/hooks` otherwise.
- **`src/app/fonts` is the one folder under `src/app` with no route.**
  `next/font/local` loads the files from the root layout, and that is where
  Next.js expects them.
- **`scripts/check-app-directory.spec.ts` enforces both halves**: every
  top-level folder of `src/app` leads to a page or a route handler, `fonts`
  excepted, and no production file imports a colocated file from outside
  its owning route folder.

## Alternatives rejected

- **Leave the folder and fix only the import spellings.** It removes the
  measurable defect at a third of the diff. Rejected because the alias
  would still hide a shared folder inside the route tree, and the rule for
  colocated files would have nothing to stand on: "shared code lives outside
  `app`" cannot be checked while the largest shared folder is inside it.
- **Empty the colocated folders too**, so that `src/app` holds route files
  and nothing else. Rejected: `admin/tours/components` and the `_hooks`
  folders are used by one route each, and Next.js documents colocation as
  safe. Moving them would separate a route from the only code it owns.
- **Pull single-route components out of `src/components` into their
  routes.** By import count about a dozen root-level components, and most
  of `forms/`, have one consuming route. Rejected: it turns a rename the
  compiler can verify into a per-file judgment, and the sorting is
  unstable, because a component that gains a second consumer has to move
  back.
- **Rename the colocated folders to the underscore form** (`_components`,
  `_data-views`). Rejected as out of scope: Next.js documents both forms as
  correct, and the gate decides ownership from where the route files are,
  not from folder names.
- **Read "route" by URL**, so that `(approver)/admin/community` counts as
  part of `admin`. Rejected: a folder rule can be checked by a script and a
  URL rule cannot.

## Consequences

- A new shared component goes in `src/components`; a new shared hook or
  reader goes in `src/hooks` or `src/lib`. A file that only one route uses
  may sit beside that route, under any folder name.
- The moment a second route imports a colocated file, the gate fails and
  names the file, its owner and this record. The fix is to move the file
  out, not to widen the rule.
- A new top-level folder under `src/app` must hold a page or a route
  handler. Adding a name to `NON_ROUTE_APP_FOLDERS` in
  `scripts/check-app-directory.ts` is a change to this decision.
- The gate does not cover an import of a route file itself. Four client
  hooks import response types straight from `route.ts` files under
  `src/app/api`; they are left as they are.
- `@/utils/…` and `@/lib/utils/…` still name one folder two ways. That
  duplication is in `src/lib` and was left alone.
- Documents under `docs/auto-generated/` and `docs/superpowers/`, and
  ADR-0008, name the old path. They describe the repository as it was when
  they were written and are not rewritten.
