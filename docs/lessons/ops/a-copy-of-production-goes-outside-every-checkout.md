<!--
This Source Code Form is subject to the terms of the Mozilla Public
License, v. 2.0. If a copy of the MPL was not distributed with this
file, You can obtain one at https://mozilla.org/MPL/2.0/.
-->

# A copy of production goes outside every checkout

**What happened (2026-12-22).** The Mongoose switch plan told the owner to
dump production with `pnpm run mongo:dump backups/rehearsal.archive`. The
owner did, from the switch worktree, so a full copy of production, members'
personal data included, landed in
`.claude/worktrees/feat-mongoose-switch/backups/`. `/backups` is gitignored,
so it could not be committed. Even so, it sat inside a checkout that agents
read and search. The plan was fixed afterwards to `~/boudreaux-rehearsal/`.
When the rehearsal ended, the archive was not there, so a search of the home
folder found nothing: the plan had changed after the dump.

`backups/` is the dump's default folder and the one its usage text shows.
That made it look like the right place.

Rules:

- A command in a plan or runbook that writes production data (a dump, a
  removed-items file, an export) names a folder outside every git checkout:
  `~/<purpose>/`, made with `mkdir -m 700`. Gitignored is not outside.
- When a plan changes a path the owner may already have used, say so to
  the owner, and keep the old path in mind when cleaning up.
- To find such a file later, look in the checkout where the command ran
  before searching anywhere else.
