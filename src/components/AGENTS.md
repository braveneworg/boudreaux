# src/components/ — Shared components

The UI rules for this folder are the ones in
[`src/app/AGENTS.md`](../app/AGENTS.md) (components, forms, styling,
accessibility, performance); read it with [`src/AGENTS.md`](../AGENTS.md)
before working here. Load `docs/lessons/react-nextjs/` before UI or bundling
work.

- Everything here is shared between routes. Import it as `@/components/…`
  and no other way.
- A component that only one route uses may sit beside that route under
  `src/app` instead; the moment a second route needs it, it moves here
  (ADR-0031, enforced by `scripts/check-app-directory.spec.ts`).
- shadcn/ui primitives are in `ui/`; reusable form fields in `forms/fields/`.
