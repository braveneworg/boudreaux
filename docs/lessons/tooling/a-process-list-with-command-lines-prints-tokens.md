# A process list with command lines prints tokens

On 2026-12-29 a push sat in its pre-push hook for ten minutes. To see what
was loading the machine, the session ran `pgrep -fl "vitest|tsc --noEmit"`.
`-l` with `-f` prints each matching process's whole command line. Two of
the matches were another tool's helper processes, started with a variable
named `…_TOKEN=<value>` in their arguments. Both values were printed into
the transcript.

No file was read, and hard constraint 2 was broken all the same: a command
line is a place secrets are kept. A program may be started with a token, a
password or a database URL as an argument, and anything that prints the
arguments prints the secret.

Rules:

- Never print another process's command line: no `pgrep -fl`, `pgrep -fa`,
  `ps aux`, `ps -ef`, `ps -o command=` or `ps -o args=`. `ps e` adds the
  environment and is worse.
- Find processes by id only: `pgrep -f '<pattern>'` prints ids and nothing
  else. Matching on the command line is safe; printing it is not.
- To say what an id is, ask for fields that hold no arguments:
  `ps -o pid=,etime=,comm= -p <pid>` (`comm` is the program's name alone),
  and its folder with `lsof -a -p <pid> -d cwd -Fn`.
- A pattern narrows what matches, not what is printed. Narrowing it to the
  expected programs did not help here: the helper's name held the word.
- When a value is printed anyway: stop, report it for rotation without
  repeating it, and wait (hard constraint 2).
