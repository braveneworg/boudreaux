# `not.toThrow` proves nothing where the errors are caught

The event-stream route's spec had "sends nothing to a browser that has hung
up", which asserted that signalling a change did not throw. The signal
catches every listener's error and logs it, so the call cannot throw:
deleting the line that drops the listener left the suite green. A reviewer
found it; the red run had never been watched for that line (2026-12-19).

Rules:

- Before asserting that a call does not throw, read the callee. If it
  catches, the assertion is true of any code. Assert on what the catch
  leaves behind: here the logger's `warn`, which a listener left on a shut
  stream sets off.
- An error thrown inside an event listener (an `abort` listener, a DOM
  handler) reaches no caller either. Node reports it as an uncaught
  exception: collect those with `process.on('uncaughtException', …)` around
  the act, give the loop a turn (`setImmediate`), and assert the list is
  empty. Remove the listener again before asserting.
- For every clean-up line (stop listening, clear a timer, close once),
  delete the line and watch a test fail on an assertion. A run that fails
  only with "Unhandled Errors" has no test for that line.

- The same holds for an absence. `not.toHaveBeenCalled()` on work that runs
  inside a catch-and-log wrapper (`boardAttachmentCleanup`) is true when the
  code threw before the call, too. Two cases of the draft module asserted
  that nothing was discarded for a draft that was not there; with the null
  guard taken out the code threw on the missing draft, the wrapper logged
  it, and both stayed green until a reviewer said so (2026-12-24). Assert
  the logger's `error` list is empty beside the absence.

See `src/app/api/board/events/route.spec.ts` and
`src/lib/services/board-reencode-job-settle.spec.ts`.
