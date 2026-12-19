# A role query behind a dialog finds the dialog's own button

While a Radix modal dialog is open, everything outside it carries
`aria-hidden`, and Testing Library's role queries leave `aria-hidden`
content out. `screen.getByRole('button', { name: 'Remove' })` then cannot
see a Remove button on the page. If the dialog has a button of the same
name, the query returns that one, silently.

## What failed

On 2026-12-19 two specs asserted that focus returns to the control that
opened a confirmation:

```ts
settle();
await waitFor(() => expect(screen.getByRole('button', { name: 'Remove' })).toHaveFocus());
```

The control was named Remove and so was the question's "yes". The question
was still open when `waitFor` first ran, its "yes" held focus, and the
assertion passed at once, before the thing under test had happened. The
report dialog's spec did the same with two buttons named Send report, under
a comment that claimed the query would throw on finding both. It never found
both: one of them was hidden.

Both tests were green and neither could fail. A reviewer found them by
reading; a mutation run would have found them too.

## Rules

- Before asserting on the page behind a dialog, wait for the dialog to go:
  `await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())`.
- Or scope the query to something that is hidden while the dialog is up, so
  it throws until then:
  `within(screen.getByRole('dialog', { name: 'Report abuse' })).getByRole(...)`.
- A confirmation's "yes" is usually named for the action, which is what the
  control that opened it is named. Assume the names collide.
- After writing a test for a fix, break the fix and watch the test fail. A
  test first seen green has proved nothing.

The same trap in Playwright:
`docs/lessons/e2e-playwright/a-role-locator-reads-hidden-behind-a-modal.md`.
