# A caught Server Action failure may be a stale page

Next.js salts every Server Action's id with a key it makes for the build,
unless `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` gives it one. This repo sets no
such key, so a build gives its actions new ids, and every merge here
deploys a new build. A tab left open across a deploy calls an id the
running build never had. Next 16.5 answers `409` with the header
`x-nextjs-action-not-found: 1`, and the browser's router throws
`UnrecognizedActionError`. Nothing is wrong with the reader's connection,
and nothing works again until the page is reloaded.

## What happened (2026-12-19)

The owner started a topic on the message board, merged a pull request, came
back to the same tab a few minutes later and started another. The console
said "the server responded with a status of 409", and the dialog said "We
could not reach the board. Check your connection and try again."

The app already had the answer: `notifyIfStaleServerAction`
(`src/components/stale-page-toast.ts`) raises one "This page is out of date
after a deploy" toast with a Reload button, and the query client's mutation
cache calls it for every failed mutation. The board does not use mutations.
It calls its actions through `useBoardActions`, whose `catch` turned every
thrown error into the connection message, and three more of its screens
caught the error the same way. A `catch` that swallows the error also
swallows the one case the app knows how to explain.

Two more things came out of the end-to-end test:

- The toast's Reload button could not be pressed while the "Start a topic"
  dialog was open. A modal Radix dialog sets `pointer-events: none` on the
  body, the toaster inherits it, and the press lands on the dialog's
  overlay. The toaster now carries `pointer-events-auto`
  (`src/components/ui/sonner.tsx`).
- A component that shows a failure in a toast of its own showed the same
  sentence twice, once without the button.

## The first fix was a convention, and review sent it back

The first version taught each of the four `catch` blocks to ask whether the
page was stale, and told the toast callers apart by comparing the message
with the stale-page sentence. Both were rules every call site had to
remember, which
[a contract spec proves the constant, not its callers](../testing/a-contract-spec-proves-the-constant-not-its-callers.md)
already warns against, and the string comparison would have stopped working
the day someone reworded the sentence.

Two more reviews each walked past the scan written for the seam. The
first scan looked at each file as a whole, so a file that used the seam
once could still call an action bare. The second matched the import path
as one spelling of it, and `../actions/board-actions` or the
`@/app/lib/...` alias went by. And one call, the report dialog's, was
still a `catch` of its own, because the abuse report answers a different
shape.

What shipped is a seam that holds the actions: `boardActionCalls`
(`src/components/board/board-action-calls.ts`) imported every Server Action
the board calls, the abuse report included, and handed each one out already
wrapped. A call the page is too old for answered a failure with the code
`STALE_PAGE` and raised the reload toast; `toastBoardFailure` read the
code. `board-action-imports.spec.ts` searches the sources for three
things, each by a module's file name in a quoted path: a source other than
the seam naming a module the seam imports; a board component naming any
module marked `'use server'`; and a `board-*` module of actions under
`src/lib/actions` the seam does not import.

Since 2026-12-24 the seam is `BOARD_ACTIONS`
(`src/components/board/board-action-entries.ts`), which lists each action
once, and `useBoardAction` (`src/components/board/use-board-action.ts`)
runs an entry: it never rejects, answers the stale page the same way, and
says a refusal in a toast for the entries that list it so.
`boardActionCalls`, `toastBoardFailure` and `useBoardActions` are gone.
The scans are the same three, with a fourth: no source uses an entry but
to hand it to `useBoardAction`.

## Rules

- A Server Action the board calls has an entry in `BOARD_ACTIONS` and is
  run with `useBoardAction`, and no other source imports one. A new one
  is one entry, and one row in `src/test-utils/board-action-rows.ts`,
  which the run's specs prove every entry by.
- What the scan does not find: an action in a module the seam does not
  import and that is not named `board-*`, called from outside
  `src/components/board`. Name a new module of board actions `board-*`.
- A board failure is said in an error toast by `useBoardAction`, for an
  entry listed as said in a toast. The scan fails on a board component
  that gives `toast.error` anything but one plain string. It reads
  `toast.error` only: a failure's words handed to `toast.message` would
  go by.
- A seam that only wraps a call still lets a caller hold the unwrapped
  thing. When the rule is "nobody calls X bare", make the seam the one
  importer of X and scan for the import, by the file's name and not by
  one spelling of its path.
- A scan is a search of text. Say in its docs what it searches for, not
  that the rule cannot be broken: a path built at run time is not found.
- Anywhere else, a `catch` that turns a thrown Server Action call into
  words for the reader asks `notifyIfStaleServerAction(error)` first and
  says `STALE_PAGE_MESSAGE` when it answers true, as the upload utilities
  do. Never write a bare `catch {` that blames the connection.
- When a second feature needs this for its own result type, give that
  feature a seam like the board's before fixing its call sites one by one.
- A spec for a component that calls an action has a case where the call
  rejects with `staleActionError()` (`src/test-utils/stale-action-error.ts`),
  beside the one where it rejects with a network error.
- To prove the browser's side, an E2E spec needs no second build. Rewrite
  the request's `next-action` header to an id no build ever had and let it
  through: the refusal is then the real server's
  (`e2e/tests/community-board-stale-page.spec.ts`). Keep the id's length:
  a malformed id gets `400` where a stale page gets `409`. The router
  treats both alike, since it reads only the header, but the spec should
  take the branch the bug took.
- Anything a toast offers to press has to be tried with a modal dialog
  open. The unit environment cannot see what takes the press.

## What this does not fix

- The `409` still happens after every deploy; the page now explains it. A
  fixed `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` at build time should keep the
  ids of unchanged actions stable across builds (Next's data-security
  guide). It is a secret, so it is the owner's to create. Untested here.
- Reloading loses what the reader had typed.
- While a dialog is open its focus trap keeps the keyboard inside it, so
  the toast's Reload button is reached with the keyboard only after the
  dialog is closed. The sentence in the dialog says to reload the page.
- The same bare `catch` is still in the contact form, the playlist save,
  the announcement form and the community submissions screens.

See also
[a pending flag around a Server Action is cleared in `finally`](a-pending-flag-around-a-server-action-is-cleared-in-finally.md).
