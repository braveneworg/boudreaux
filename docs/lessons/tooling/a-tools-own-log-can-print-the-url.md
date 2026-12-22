# A tool's own log can print the URL

Taking a connection URL out of our own messages does not keep it off the
terminal: the tool the script runs may print it. On 2026-12-22 the restore
was changed to run `mongorestore` with an argument list and print no message
holding the URL, and its commit said the URL was never printed. A real run
with a made-up login on the Docker Mongo showed mongorestore's own log line:
`error connecting to host: failed to connect to mongodb://user:<password>@…`.
The restore streamed that line to the terminal unchanged.

Rules:

- Before saying a script never prints a secret, run it on the path where the
  secret would show: a failed login, a refused connection, a bad archive.
  Use a made-up credential against the Docker Mongo, and grep the whole
  output, the tool's log included, for it.
- A script that shows a tool's log passes it through a redactor, a line at a
  time so a secret split across two chunks is still caught.
  `scripts/mongo-restore.ts` replaces the URI's password with `***`.
- A unit spec that mocks the tool proves only the script's own messages;
  say so, or test the redaction with a log line that carries the secret.
