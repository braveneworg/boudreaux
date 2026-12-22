# A repo-wide grep reads the env files

Every worktree carries copies of the main checkout's `.env*` files (root
`AGENTS.md`), and they sit at the repository root. `grep -rn NAME .` with no
`--include` reads them, as does `grep -rn NAME . --exclude-dir=node_modules`.
Hard constraint 2 forbids grepping them, because any matching line is
printed with its value.

On 2026-11-08 a sweep for `STRIPE_PRICE` to prove a build arg dead ran
`grep -rn 'STRIPE_PRICE' . --exclude-dir=node_modules …`. It printed one line
from `.env.example` (an empty placeholder) and no secret, but only because
`.env` and `.env.local` happened not to contain the name. The same command
for a name they do contain would have printed a live value into the
transcript.

On 2026-12-18 it happened again, through a subagent. Two reviewers were
started on the same branch. One prompt carried the exclusion written out;
the other said only "never grep any `.env*` file". The second composed its
own `git grep -n -i -E 'pusher' -- . ':!CHANGELOG.md' …`, left the env files
in, and printed eight lines of `.env.example`. A prohibition is not a
pathspec: an agent adds the exclusions it was handed and no others.

On 2026-12-22 it happened twice more in one session, each time to find a
file's callers before changing it: `grep -rn NAME --exclude-dir=node_modules
--exclude-dir=.git --exclude-dir=.next .`. The excluded folders made the
command look careful; the env files are files and were read. Neither name was
in them. Reaching for "every reference" is when the bare `.` slips in: search
`git grep -n NAME -- . ':!.env*' ':!**/.env*'` instead.

Rules:

- Search named directories (`src scripts e2e .github stripe-webhook`) or
  restrict by file type with quoted `--include` globs. Never grep `.` bare.
- When the whole tree must be searched, exclude the env files explicitly:
  `--exclude='.env*' --exclude='.envrc'`. `--exclude-dir` does not cover
  them; they are files.
- `git grep` searches tracked files only, so it skips the gitignored `.env`
  and `.env.local`; it still reads the tracked `.env.example`, which the
  deny rules block, so add `-- ':!.env*'`.
- A prompt that sends a subagent searching the tree carries the exclusion
  itself, ready to paste: `-- . ':!.env*' ':!**/.env*'`. Telling it not to
  grep the env files is not enough.
- If a value from one of them appears, stop and report it for rotation
  (hard constraint 2), even when it looks like a placeholder.
