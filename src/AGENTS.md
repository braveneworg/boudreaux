# src/ — Architecture & TypeScript

Deeper rules: [`src/app/AGENTS.md`](app/AGENTS.md) (UI, forms, styling; it
also governs `src/components/`),
[`src/lib/AGENTS.md`](lib/AGENTS.md) (server layer). Lessons: load
`docs/lessons/react-nextjs/` before UI/bundling work and
`docs/lessons/mongo/` before data work.

## Architecture

- Server Components by default; `'use client'` only for interactive
  components. Client Components never call services, repositories, or Mongoose —
  Server Actions for mutations, API routes for queries. Mark server-only
  modules with `'server-only'`.
- Mutations → Server Actions (`src/lib/actions/`). Queries → API routes
  (`src/app/api/`), REST conventions: plural nouns (`/api/releases`), correct
  verbs (GET read, POST create, PUT/PATCH update, DELETE remove).
- Gate routes with `withAuth` / `withAdmin`
  (`src/lib/decorators/with-auth.ts`) and Server Actions with `gateAction`
  (`src/lib/auth/action-gate.ts`), or mark the action module public;
  `scripts/check-server-action-gates.spec.ts` enforces it. Rate-limit with
  `withRateLimit`.
- Validate all external input (user input, API responses, Server Action args)
  with Zod (`src/lib/validation/`) before use.
- Every API route and Server Action handles errors with `try`/`catch` and
  returns appropriate HTTP status codes.
- `src/app` holds only routes and the files a single route uses; anything
  shared between routes lives outside it — components in `src/components`,
  the rest in `src/hooks` or `src/lib` (ADR-0031). A file beside a route may
  be imported by production code only from inside that route's folder;
  `scripts/check-app-directory.spec.ts` enforces it.

## Client data fetching

- TanStack Query with `fetch` to API routes, forwarding the `AbortSignal` for
  automatic cancellation. Stable keys from `src/lib/query-keys.ts`. Never call
  API routes directly from components — wrap each in a custom hook (e.g.
  `useArtistsQuery`) that forwards the signal and abstracts the query, with
  jsdocs explaining behavior and return value.
- `{ cache: 'no-store' }` only for never-cacheable requests (e.g. auth
  status); otherwise rely on TanStack Query caching/invalidation.
- Each `useEntityQuery` hook takes a trailing, spread-last options override
  (`QueryOptionsOverride` / `InfiniteQueryOptionsOverride` from
  `@/hooks/query-options`) so call sites tune `enabled`/`staleTime`/etc. while
  `queryKey`/`queryFn` (and infinite paging) stay locked.

## TypeScript

- No `any`, no non-null assertion (`!`) — define a narrower type or handle the
  null. Prefer specific types over `unknown` / `Record<string, unknown>`.
- Explicit types on function params, and on the return values of hooks,
  utilities and the server layer. Components never annotate their return
  type — TypeScript infers it from the JSX, and the local
  `boudreaux/no-component-return-type` rule removes `: ReactElement` /
  `: JSX.Element` on `--fix`. Never annotate what a literal already states
  (`no-inferrable-types`). `interface` for object shapes; discriminated unions
  for variants; `as const` over enums. Reuse existing types before adding new
  ones.
- Arrow functions over `function` (enforced by `prefer-arrow-functions`; App
  Router special files are exempted in config). Code needing `this` /
  `arguments` / `new` → use a `class` or restructure; never suppress.
- Named exports only — except App Router files that require a default export
  (`page`, `layout`, `loading`, `error`, `not-found`, `template`, `default`,
  `route`, `middleware`).
- Never suppress lint/type errors — no `oxlint-disable`, no `@ts-ignore` /
  `@ts-expect-error` / `@ts-nocheck`. Fix the code, or — only when a rule is
  genuinely inapplicable — scope it in an `overrides` block in `.oxlintrc.json`.
- Prefer destructuring everywhere, including function parameters. Implicit
  return for single-expression bodies; no parens around single params.
- Imports use path aliases — never `../../` traversal except adjacent files:
  `@/*`→`src/*` (so `@/components/*`→`src/components/*`),
  `@/hooks/*`→`src/hooks/*`, `@/lib/*`→`src/lib/*`,
  `@/utils/*`→`src/lib/utils/*`. Shared components are imported as
  `@/components/…` and no other way; `@/app/components` and `@/ui` are
  rejected by lint.

## Unit testing (Vitest)

- Spec files `.spec.ts(x)` adjacent to source. `describe`/`it`/`expect`/`vi`
  are globals — never import them from `vitest`. In server-only specs,
  `vi.mock('server-only', () => ({}))`.
- Mock external deps (Stripe, SES) at the service-layer boundary; a repository's
  unit spec mocks Mongoose with `src/test-utils/fake-data-model.ts`. Test
  behavior and output, never implementation details. One condition per test —
  never `expect` inside a conditional.
- Deterministic and independent of network, time, and ordering. Remove
  orphaned tests when code is deleted, and orphaned code when tests are
  removed.
- Unit specs have no database. Every unit project runs with `DATABASE_URL`
  set to `UNIT_DATABASE_URL` (`vitest.config.ts`, `localhost:1`), whatever
  the shell exports, so a spec that leaves a repository real times out
  locally as it does in CI; stand in for the repository at its boundary.
- Unit specs load no env file. `setupTests.ts` stands in for `dotenv` in
  every project, so a script that calls `dotenv.config` as it is imported
  loads nothing into the spec that imports it. A spec may bring a stand-in
  of its own; it never lifts this one (`vi.unmock`, `vi.importActual`).
  `scripts/check-env-file-loaders.spec.ts` fails on a spec that names
  `dotenv` and is not on its list, and on a source that names a loader the
  stand-in does not cover (`require('dotenv')`, `dotenv/config`,
  `process.loadEnvFile`, `@next/env`).
- Contract specs (`*.contract.spec.ts`, Docker Mongo) seed and check rows
  through `src/test-utils/contract-db`, never the repositories; see
  `docs/lessons/testing/contract-specs-seed-through-the-driver.md`.
- Target 90–95% coverage (exclude config, types, interfaces);
  don't regress the `COVERAGE_METRICS.md` baseline.

## Naming

| Artifact         | Convention                        | Example                                   |
| ---------------- | --------------------------------- | ----------------------------------------- |
| Component file   | kebab-case                        | `user-profile.tsx`                        |
| Component export | PascalCase                        | `export function UserProfile`             |
| Page / API route | folder name                       | `/profile/page.tsx`, `/api/auth/route.ts` |
| Type / Interface | PascalCase, filename matches      | `User.ts`, `UserProfile.ts`               |
| Enum             | PascalCase, filename matches      | `UserRole.ts`                             |
| Hook / Context   | `use` prefix, filename matches    | `useAuth.ts`                              |
| Service          | PascalCase + `Service`            | `UserService.ts`                          |
| Util             | camelCase export, kebab-case file | `format-date.ts`                          |
