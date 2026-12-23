# A rethrow behind a recovery read carries only what the read survives

`ProducerRepository.findOrCreateByName` catches a failed create, looks the
name up again, and throws only when the lookup finds nothing. On 2026-12-23
that throw was changed from a plain `Error` to a `DataError` with the
create's code. Its comment and its commit message said this kept "a timeout
or an outage" from being read as an unexpected error.

The review found that the second half claimed too much. While the database
stays unreachable, the lookup in the catch rejects first, with its own
`UNAVAILABLE`, and the throw below it never runs. The throw is reached by a
timeout, by a refused value, or by an outage that ended between the two
calls.

The spec's case used a timeout, so it was on a path production takes. A
case written from the comment, with a server-selection error and a lookup
faked to answer `null`, would have passed on a path production cannot take.

Rules:

- Before a comment, a commit message or a test names the failures a `throw`
  carries, list what runs between the failure and the throw. A read in
  between throws first for every failure it shares with the write.
- In the spec for such a catch, fake the recovery read as the real failure
  would leave it: when the server is gone, the read rejects too.
- A commit message that repeats a comment's claim is fixed with the comment,
  while the commit is still unpushed.
