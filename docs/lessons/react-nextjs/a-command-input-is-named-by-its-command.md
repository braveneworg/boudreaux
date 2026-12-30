# A cmdk input is named by its Command

cmdk gives its input an `aria-labelledby` that points at a hidden label of
its own, and `aria-labelledby` wins over `aria-label`. An `aria-label`
passed to `CommandInput` is in the markup and is never read.

On 2026-12-29 the search field of a new topic's category list was given
`aria-label="Search categories"`. It had no name for a screen reader, and
`getByRole('combobox', { name: 'Search categories' })` found nothing in
five unit cases.

Rules:

- The search field of a `Command` is named with `<Command label="…">`,
  never with `aria-label` on `CommandInput`.
- cmdk marks the option the keys are on with `aria-selected`. The option
  that is the field's value is marked with `aria-checked`, and a spec asks
  for it with `getAllByRole('option', { checked: true })`.
