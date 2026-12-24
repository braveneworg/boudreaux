# A warning for each row buries the result

On 2026-12-24 a `mongosh` script stored 2,000 scratch rows on the Docker
Mongo for a query-plan check. It wrote each position as `NumberLong(i % 50)`.
`mongosh` warns about a number given to `NumberLong`, once for every call,
and the script was fed on stdin, which `mongosh` reads as its prompt and
echoes line by line. The run printed 242 KB. The script's own last line,
"inserted 2000", was past the point where the output was cut, so nothing
on screen said whether the rows were stored. A second command counted
them.

Rules:

- In `mongosh`, give a 64-bit value as text: `NumberLong(String(n))`. That
  prints no warning.
- Pass a script as `--eval "$(cat script.js)"`, not on stdin. `--file`
  reads inside the container, where a file on the host is not.
- A script that writes is checked by a count in the next command, not by
  what its own output seemed to say.
- Its first line names the database it may write to and throws on any
  other: `if (db.getName() !== '<scratch>') throw new Error(…)`.
