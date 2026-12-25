# A class named only in a spec goes into the site's stylesheet

On 2026-12-25 a test util was written that compiles one Tailwind class and
returns the rule Tailwind writes for it (`src/test-utils/tailwind-rule.ts`).
Its spec proved that a variant's addition to the selector is kept, with a
class made up for the case: `max-md:has-data-example:hidden`.

Tailwind v4 finds class names by reading the project's files, and
`src/app/globals.css` names no `@source` that narrows it. A spec file under
`src/` is read like a page. A whole class name written in one is a class in
use, and its rule is written into the stylesheet every visitor downloads.
No page used that class. A reviewer of the branch saw it. No build was run
to measure it.

The case now asks for a class the board already ships.

Rules:

- A spec that names a Tailwind class names one the site already uses, or
  one Tailwind writes nothing for. Search `src/` for the class before
  writing it in a spec.
- This holds for a stand-in too: a mocked constant, a fixture, a `className`
  handed to a component under test. Give a stand-in a name Tailwind makes
  nothing of, such as `a-stand-in`, not a class no page has.
