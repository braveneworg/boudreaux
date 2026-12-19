# An event stream the server refused is closed for good

`EventSource` reconnects by itself only when the connection is lost. When
the server answers the request with an error status it fails the stream:
`readyState` goes to `CLOSED`, one `error` event fires, and the browser
never asks again.

The board's first event-stream hook relied on the browser's reconnect, and
the decision record said a deploy's dropped streams "open again by
themselves". They do not: the reconnect a few seconds later meets nginx's
502 while the app restarts, and every board that was in front would have
stayed on polling until its tab was hidden and shown again. Reading the
claim back against the specification caught it before it shipped
(2026-12-19).

Rules:

- Listen for `error` and look at `readyState`. `CONNECTING` means the
  browser is retrying; leave it alone. `CLOSED` means it has given up; open
  a new stream yourself, after a delay.
- Spread that delay by a random part for each tab. A deploy cuts every
  stream in the same instant, and a fixed delay brings them all back in one.
- Clear the retry wherever the stream is closed on purpose (tab hidden,
  component unmounted), or it opens a stream nobody holds.
- A 429 at a connection limit and a 404 are refusals too. Size the delay so
  that retrying one forever is cheap.
- happy-dom and jsdom have no `EventSource`: fake it in a harness with
  `refuse()` (closed, then `error`) and `drop()` (connecting, then `error`)
  so both paths are tested. See `src/test-utils/board-stream-harness.tsx`.
