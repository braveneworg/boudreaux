# Tailwind writes a theme variable only where a class built uses it

On 2026-12-25 `tailwindRuleOf` (`src/test-utils/tailwind-rule.ts`) read the
length of one step of the spacing scale from the compiled stylesheet
(`--spacing: 0.25rem`), to give `calc(var(--spacing) * 14.5)` as `3.625rem`.
Where the stylesheet named no such length it went on with `NaN`. A reviewer
asked for that to throw.

It was made to throw as soon as the stylesheet was read, and nine cases
went red: every class with no length on the spacing scale, `min-h-svh` and
`bg-menu-item-tan-100` among them. Tailwind's compiler writes a variable of
the theme into `:root` only when a class it builds reads that variable. For
most classes the stylesheet has no `--spacing` at all, and that is not a
fault.

It now throws only when a declaration reads the spacing scale and the theme
gives it no length.

Rules:

- What `compile().build()` returns holds the theme only as far as the
  classes built use it. A missing variable is a fault only for a class that
  reads it: look for it when the value is needed, not before.
- A fallback that looks like sloppiness may be the path most inputs take.
  Before replacing one with a throw, run the specs with the throw in and
  see which inputs reach it.
