# Check a commit landed before staging the next

Two commits were run in one shell command on 2026-12-23: stage everything
but the lessons and commit, then `git add -A` and commit the lessons. The
first was rejected by commitlint (a 52-character header). Its changes
stayed in the working tree, the second `git add -A` staged them, and they
were committed under `docs(lessons)`, a type that ships no fix.

Nothing had been pushed. `git reset --soft HEAD~1` put the commit back in
the tree and both were made again, one at a time.

## Rules

- One commit per command. Read its result before staging anything else.
- If two must share a command, join them with `&&`, so a rejected commit
  stops the rest.
- Count the header before committing: prefix, gitmoji (two) and subject
  must come to 50 or fewer.
- After any commit, `git show --stat HEAD` should list the files the
  message describes and no others.
