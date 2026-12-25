# A Cancel button works for as long as it is drawn

A control that cancels work by firing an `AbortSignal` does something only
while some line still reads the signal. The control is drawn for as long as
the state that shows it is set, and that state is usually cleared in a
`finally`, after every `await` of the work. Each `await` between the last
read of the signal and the `finally` is a stretch where the button is on
screen and does nothing.

## What failed

The board's upload asks for an address, `PUT`s the file, confirms it, and
then reads the member's draft attachment again
(`src/components/board/use-board-attachment-upload.ts`). On 2026-12-25 the
fix for "Cancel upload only stops the `PUT`" read the signal at two more
points: before the confirm, and when the confirm answered, where a
cancelled file is removed. It did not read it after the read that follows.
The row is drawn until that read has answered. A press there showed
"Cancelling the upload of demo.mp3." and then the file as the member's
draft attachment, to be posted with their next message: the fault the
change was for, one request later.

Eight new cases were green. Each placed the press at a point the fix had
been written for. The spec review found it by tracing every `await` from
the press to the `finally`.

## Rules

- List every `await` between the start of the work and the line that takes
  the control off the screen. For each, say what a press during it does. A
  press that does nothing is either handled, or the control is taken away
  before that `await`.
- Read the signal after the last `await`, not only before the step it was
  first meant to stop.
- Write a case for a press during each `await`, the last one included. A
  read the test answers itself (`serveDraft` given a promise, in
  `src/test-utils/board-composer-scene.tsx`) places the press there.
- A stretch that cannot be closed is said: here the answer of a confirm
  that never arrives leaves nothing to name the file by.
