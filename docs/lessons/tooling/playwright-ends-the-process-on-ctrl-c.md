# Playwright ends the process on Ctrl-C

A script that drives a browser with `chromium.launch()` has a listener on
SIGINT that it did not write. Playwright closes the browser and then calls
`process.exit(130)`. No `finally` runs after that.

## What failed

The board bot makes one of its accounts an admin and takes that back in a
`finally`. It had a SIGINT listener of its own, so that Ctrl-C would end the
run in order, and a comment that said so. Interrupted on Docker it left 44
sessions, an admin and three moderators behind. On the live database those
would have been real. Reading the code had not shown it; pressing Ctrl-C did.

Two more ways out of the same `finally` were found in the same review:

- A listener that is added late. The admin was made before the build, and the
  listener came after it.
- An error nobody waits for. A handler given to `context.route()` that
  rejects is waited for by nobody, and Node ends the process over it.

## Rules

- Launch with `handleSIGINT: false`, `handleSIGTERM: false` and
  `handleSIGHUP: false` when the script has anything to put back, and listen
  to all three itself, from before the first write until after the last.
- Start such a script with `node --import tsx <file>`. The `tsx` command
  passes a signal on to the program it started and kills that within a tenth
  of a second when it does not answer, which one that is busy does not.
- Catch inside a `context.route()` handler, and answer with `route.abort()`.
- Try the clean-up by interrupting a real run on Docker, and look at the rows.
  Send the signal to the whole process group (`kill -INT -- -<group>`), as a
  terminal does: `pnpm` and `tsx` hear it as well, and `tsx` ends a program
  that has no listener left.
