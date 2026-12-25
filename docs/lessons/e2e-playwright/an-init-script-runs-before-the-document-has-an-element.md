# An init script runs before the document has an element

`page.addInitScript` runs its function when the document is created, before
the parser has made `<html>`. `document.documentElement` and `document.body`
are `null` there. A line that uses one throws and the rest of the script
never runs. The run's output showed nothing of it: the page loaded as
usual.

On 2026-12-24 a probe for the featured-artists popover race
([a closed popover hands focus back after it is gone](a-closed-popover-hands-focus-back-after-it-is-gone.md))
installed three things in one init script: a log of `focus()` calls, a
`MutationObserver` on `document.documentElement`, and last a wrapper that
delays zero-delay timers. The `observe` call threw, so the wrapper was
never installed. The probe ran, the popover stayed open, and the run read
as "the delayed focus return does not close it".

The log gave it away: it held no line from the observer, and the focus
return came 184 ms after the pick, where a delayed one would have come
after 550 ms. With the observer on `document` the same probe lost the
popover every time.

Rules:

- In an init script, observe `document`, not `document.documentElement` or
  `document.body`, and attach listeners to `document` or `window`.
- Put each thing an init script installs in a script of its own, or the one
  that matters first. A throw then costs only its own part.
- A probe that changes the page says so in its own output: log a line from
  inside the patch, and read the run for it before reading the result.
- A probe whose result is "nothing happened" is checked against a number
  the patch must move: here, when the focus return ran.
