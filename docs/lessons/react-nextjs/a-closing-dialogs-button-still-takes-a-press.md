# A closing dialog's button still takes a press

Radix keeps a dialog's content mounted while its exit animation runs:
`Presence` waits for `animationend` before it unmounts. For those 200ms the
dialog's buttons are still in the page, still focused and still pressable.

An `AlertDialogAction` whose handler starts a Server Action therefore runs
twice on a double press. The first press closes the dialog and sends. The
second lands on the same button, on its way out, and sends again.

## What failed

On 2026-12-19 the board's moderation controls and its abuse report were
given a question to answer before they act. Each question's "yes" called
its action and let Radix close the dialog. A double press on "Send report"
sent two reports, and every admin would have been written to twice. Before
the question existed, the form's own button had disabled itself while it
sent; the question's button had no such state.

The unit specs could not see it. The DOM they run on has no animations, so
the content unmounts at once and a second press has nothing to land on. A
reviewer found it by reading `alert-dialog.tsx`.

## The fix

`BoardConfirm` holds the question open until the action has settled. Its
"yes" calls `event.preventDefault()`, which is how Radix is told not to
close (`composeEventHandlers` skips its own handler for a default-prevented
event), and the component closes the question itself in `finally`.

A yes is refused in two states, and both are needed:

- while the action runs;
- while the question is not open, which covers its fade-out.

The first version had only the first. It cleared its pending flag in the
same update that closed the question, so the button was live again for
exactly the 200ms this lesson is about. A second reviewer found that.

Yes is marked `aria-disabled` and its handler returns early. It is not
`disabled`: a disabled button drops focus, the dialog is left with nothing
focusable, and Tab walks out into the page behind. Cancel and Escape stay
live throughout, so a request that never answers cannot hold the reader in
the question.

When the question closes because its action settled, the caller's pending
flag has cleared by the time focus returns, so the control that asked can
take it. When the reader closes it early, the control may still be switched
off and focus is left on the page. The report dialog, whose form sits in
view again at that point, keeps its own sending flag and sends focus to its
field.

## Rules

- A button that closes a dialog and starts work must not be pressable
  twice. Refuse the press while the work runs **and** while the dialog is
  closing. Disabling the control behind the dialog does not help: that is
  not the button being pressed.
- Do not clear the guard in the update that starts the close. Derive it
  from "is open" so the exit animation is covered without a second flag.
- The handler a confirmation is given returns its promise. Wrapping it as
  `() => void act()` throws away the one thing the dialog needs to wait on.
- Unit specs can see it only if the closing dialog is kept in the page:
  `holdClosingDialogs` (`src/test-utils/press-and-confirm.ts`) reports the
  animation Radix waits for.
- Prove it in E2E both ways (`e2e/tests/community-board-report.spec.ts`):
  hold the request with `page.route` and `dblclick()`; then stretch the
  exit animation with a style tag, wait for `data-state="closed"`, press
  again with `force`, and count the requests.
