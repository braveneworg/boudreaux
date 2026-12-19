# A role locator reads "hidden" for everything behind a modal

While a Radix modal dialog is open, everything outside it carries
`aria-hidden`. Playwright's role locators leave `aria-hidden` content out,
so `getByRole(...)` finds nothing behind the dialog, and
`expect(locator).toBeHidden()` on it passes at once. The dialog stays
mounted through its exit animation, so this holds for a moment after it is
answered too.

## What failed

`community-board-moderation.spec.ts` approves a held message and then waits
for it to leave the moderator's queue:

```ts
const queued = moderatorPage.getByRole('article').filter({ hasText: LINK_LINE });
await queued.getByRole('button', { name: 'Approve' }).click();
await expect(queued).toBeHidden();
```

On 2026-12-19 Approve was given a question to answer first. The spec
answered it and kept the same wait. From then on the wait passed while the
question still covered the page, before the approval had reached the
server, and the next step, a visitor loading the topic, raced it.

It passed on the dev server several times and failed on the production
build with four workers: the visitor's page loaded first and its next read
was ten seconds away, the length of the assertion's timeout.

A probe settled it. With the question open and unanswered, so the message
was certainly still held, `expect(queued).toBeHidden({ timeout: 1000 })`
passed.

## The fix

`confirmBoardQuestion` presses the question's button and then waits for the
question itself to be gone. `BoardConfirm` holds a question open until its
action has settled, so that wait is the action's outcome, and afterwards the
page beneath is back in the accessibility tree for the caller's own
assertion.

## Rules

- After pressing anything inside a modal, wait for the modal to go before
  asserting on the page beneath it.
- A `toBeHidden()` on a role locator proves nothing while a dialog is open.
  Prefer a positive signal: the toast, the changed row, the dialog's own
  disappearance.
- When a control gains a dialog, reread every assertion that follows a press
  of it. The ones that waited on the page were written for a page that was
  not covered.
- A spec that passes on the dev server has not passed. Run it against the
  production build with the CI worker count before calling it done.
