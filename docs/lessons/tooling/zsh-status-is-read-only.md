# zsh's `status` is read-only

The Bash tool runs zsh, where `status` is another name for `$?` and cannot
be assigned. `cmd; status=$?` fails with "read-only variable: status", and
zsh runs nothing that follows it on the line.

On 2026-12-23 a contract spec was run under a lock directory other builders
wait on: `mkdir <lock>; <run>; status=$?; rmdir <lock>; echo "exit=$status"`.
The run finished, the assignment failed, and the `rmdir` never ran. The lock
stayed taken until it was removed by hand in the next command.

Rules:

- Never name a shell variable `status` in zsh. Use `rc`. The same goes for
  `path` ([zsh-path-is-tied-to-path](zsh-path-is-tied-to-path.md)).
- A clean-up that others wait on goes where a failure before it cannot skip
  it: `{ <run> } always { rmdir <lock> }`.
- After a command that stopped part-way, check by name what it was to
  release before running anything else.
