# `m-0` on a child cancels its parent's `space-y`

On 2026-12-22 the board's reply field was found touching the votes of the
reply above it. The thread was `space-y-3`, so 12px should have stood between
them; a browser measured 0.

Tailwind v4 puts the space on each child but the last, through
`:where(& > :not(:last-child))`, which has no specificity. Any utility that
sets the child's bottom margin (`m-*`, `my-*`, `mb-*`) wins over it, and the
list of replies was `m-0`.

Rules:

- Do not put `m-0` on a child of a `space-y-*` parent: it removes the space
  below that child. It resets nothing, as Tailwind's preflight already has.
  On the last child it is harmless, since no space goes below that one.
- When a child needs a vertical margin of its own, space the parent with
  `flex flex-col gap-*` instead.
- A unit spec sees class names and never a box. Prove spacing in a browser,
  as `community-board-thread-spacing.spec.ts` does.
