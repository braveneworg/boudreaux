# The Mongoose switch: plan for #984 and #985

- **Status**: approved by the owner on 2026-12-22, with the decisions in
  section 7. #984 is being built from it.
- **Date**: 2026-12-21
- **Tickets**: #984 (scripts, maintenance, rehearsal), #985 (the switch).
  Both are part of spec #970 and follow
  [ADR-0036](../adr/0036-mongoose-replaces-prisma.md).
- **Branch**: `feat/mongoose-switch`, draft PR #995. #984 adds one more group
  of commits to it. #985 merges it.

## 1. Where things stand

Production still runs the Prisma version. Its 54 collections are named after
the Prisma models (`User`, `ReleasePurchase`, …). The branch reads them under
new, plural names (`users`, `releasePurchases`, …), set in every schema in
`packages/data-models`. Index names did not change, so no index is rebuilt.

The branch's two deploys refuse to start while any old name exists:
`scripts/check-collection-names.ts` runs in `deploy.yml` before the index step,
and in `deploy-stripe-webhook.yml` before `sam deploy`. Merging the branch
before the renames therefore deploys nothing. It does not break production.

The goal of the switch is a short window in which:

1. nobody can write to the database,
2. the collections are renamed and the leftovers removed,
3. the new app and the new webhook are deployed and checked,
4. the site reopens, and Stripe's held deliveries are processed.

The way back must be rehearsed as carefully as the way forward.

## 2. What #984 builds

### 2.1 The switch scripts

They live in `scripts/switch/`. They connect through
`scripts/database/with-database.ts`, so a URL without a database name is
refused. Every script:

- runs as a **dry run by default** and changes data only with `--apply`;
- is **safe to run twice**: a second run finds nothing left to do and says so;
- **prints counts only**, never a document, an email address or a value;
- takes `DATABASE_URL` scoped to the command, never exported;
- gets ask rules in `.claude/settings.json`, held by
  `scripts/check-database-ask-rules.spec.ts`;
- has unit specs for its decisions and a contract spec on the Docker Mongo
  for what it does to a real database.

**`count`** prints, per collection, the documents under the old name and
under the new name. It also prints:

- orphaned rows, per relation in `packages/data-models/src/delete-rules.ts`:
  a row whose required parent is not stored;
- fields no schema names, per collection, with how many documents hold each;
- the collections of the seven unused models (2.2), and any row that still
  links to them;
- the live chat's (`ChatMessage`, `ChatUser`, `ChatRateLimitLog`) and community
  submissions' (`Submission`, `SubmissionReport`, `SubmissionViewEvent`,
  `SubmissionAttachment`) collections, counted only (ADR-0032, ADR-0035);
- orphaned purchases on their own line: a `ReleasePurchase` whose user or
  release is not stored.

Its output is the list the owner approves before the switch. It is also what
`verify` compares against.

**`rename`** renames each old collection to its new name with MongoDB's
`renameCollection`. It keeps the documents and the indexes. Before renaming
anything it refuses if:

- a new name already holds a document (something wrote under it too early,
  see `docs/lessons/mongo/a-new-name-must-not-be-created-before-the-rename.md`);
- both names exist for one collection and the old one is not empty.

When a new name exists but is empty, it drops the empty collection first and
says so. A collection already renamed is skipped. Renames are not
transactional, so a run that stops half-way is finished by running it again.

**`reverse`** renames back. It refuses while any collection that only the new
version writes holds documents. The rehearsal finds out whether there is one.
It never drops a collection with documents in it.

**`clean-up`** first writes everything it will remove to one gzip'd
JSON-lines file: one line per document or field, with its collection and its
full content. Only then does it remove anything. It removes:

- orphaned rows, child first, following the delete rules. Orphaned purchases
  and bans are never removed (removing a ban would lift it). They are listed
  in the file as "kept";
- fields no schema names, with `$unset`, on the documents that hold them;
- the collections of the seven unused models, even while rows link to them:
  nothing reads them. An optional link to one (`release.tagId`) is set to
  null, as its delete rule did; a required one (`artistLabel.labelId`) is
  left as it is.

It does not touch the chat and submission collections. A second run finds
nothing to remove and writes an empty file. A **`restore-removed`** mode puts
the file's contents back, so the way back can undo a clean-up.

**`verify`** checks that:

- every new name holds the old count, minus what the clean-up file lists;
- no old name is left;
- `scripts/ensure-indexes.ts` reports no index to drop;
- the name guard passes.

It exits 1 on any difference and names it.

### 2.2 The seven unused models

`Authenticator`, `Genre`, `Label`, `Tag`, `Variants`, `Instrument` and
`GuestDownloadCount` are still in `packages/data-models`. If their collections
are dropped while their schemas stay, the index script creates the
collections again on the next deploy.

So #984 removes them from the package too, in its own commit, after a grep
shows nothing reads them. The relations that point at them leave the delete
rules with them. The name guard then no longer knows their old names, so
`clean-up` must drop those collections before the app deploys.

### 2.3 The maintenance page

nginx serves a static page with status 503 when a flag file exists on the
host, for every path except `/api/health` (so the deploy's health check still
reaches the app). The page says the site is being updated and will be back
shortly.

- The flag is `~/boudreaux/maintenance/on`, mounted read-only into the nginx
  container. The page sits in the nginx image beside today's `50x.html`.
- A manual workflow, `maintenance.yml`, has one input, `on` or `off`. It
  touches or removes the file over SSH and reloads nothing: nginx checks the
  file on each request.
- `nginx/nginx.conf` gets the condition and a test in
  `scripts/ci/nginx-config-test.spec.ts`.
- The site stays down for visitors while the app behind it can be changed
  and checked from the host.

The owner chose this over a page the app renders, which would need an app
deploy to turn on.

### 2.4 Pausing the webhook

The Lambda reads an SSM parameter, `/fakefour/stripe/webhook-paused`. While
it holds `true`, every delivery is answered with 503 before anything is read
or written. Stripe retries a failed delivery with backoff for up to three
days, so nothing is lost while the window lasts.

- The value is read at most once a minute and cached, so a pause takes up to
  a minute to apply. The runbook waits for it.
- The same `maintenance.yml` workflow sets it, so one run closes both doors.
- The handler test covers paused, not paused, and a missing parameter
  (not paused).

This change has to reach production **before** the switch, on main, in its
own small PR. During the window the deployed webhook is the old one, and it
can only pause if it already knows how. The same applies to the maintenance
page's nginx change. So #984 opens one PR into main for both, separate from
#995.

### 2.5 The paths no check covers

The #983 review found three ways the old or new code could reach the wrong
database. #984 closes them.

1. **Automatic step back on a failed deploy.** `scripts/ci/deploy-remote.sh`
   puts back the images it found on the host when the new ones fail their
   health check. On the switch deploy those are Prisma's, on a renamed
   database. So the script never steps back while the site is in maintenance
   (the host's flag file): the switch deploy runs in maintenance, and a
   failure then leaves the site there with the run red. Nothing has to be
   remembered, and the step back returns once the page comes down. The plain
   rule: after the renames, only the way back in section 5 may start the old
   code.
2. **`scripts/manual-deploy.sh` and `scripts/force-container-refresh.sh`**
   start whatever `latest` names, and a refused deploy has already moved
   `latest`. Both are deleted (the owner's decision): the Rollback workflow
   and a re-run of a deploy cover what they did.
3. **The webhook's database.** Its deploy checks the database in the
   repository secret `DATABASE_URL`, while the Lambda connects to the one in
   SSM `/fakefour/database-url`. The runbook has the owner confirm they name
   one database, without printing either.

### 2.6 The runbook

`docs/instructions/mongoose-switch-runbook.md` lists every command of
sections 4 and 5 in order. For each step it gives what to check before
moving on, and how long it took in the rehearsal. It is written from the
rehearsal, not before it.

## 3. The rehearsal

### 3.1 The copy

The owner dumps production and restores it into the Docker Mongo under a
database of its own, `boudreaux-rehearsal`:

```bash
# On the owner's machine; the production URL is typed by the owner, never shared.
DATABASE_URL='<production URL>' pnpm run mongo:dump ~/boudreaux-rehearsal/rehearsal.archive
mongorestore --uri='mongodb://localhost:27018/?replicaSet=rs0' \
  --archive="$HOME/boudreaux-rehearsal/rehearsal.archive" --gzip --drop \
  --nsFrom='<production database name>.*' --nsTo='boudreaux-rehearsal.*'
```

The archive keeps production's database name, so the restore maps it onto
`boudreaux-rehearsal`. `pnpm run mongo:restore` with the rehearsal URL does
not: it restores nothing and still exits 0
(`docs/lessons/mongo/a-restore-under-another-name-needs-the-names-mapped.md`).
The restore's last line must report the documents restored, not 0. The
folder is a new one outside the repository, since the dump deletes all but
the five newest archives in the folder it writes to.

The archive holds members' personal data. It stays on the owner's machine,
outside the repository, and it and the database are deleted when the
rehearsal ends. I read only counts from it.

### 3.2 What is rehearsed

1. `count` on the copy. The owner approves the clean-up counts here.
2. Forward, exactly as in section 4, against `boudreaux-rehearsal`. The
   branch's app and webhook stand in for the deploy: a local production build
   (with no `.env` in the build, per
   `docs/lessons/tooling/a-local-standalone-build-carries-the-env-file.md`)
   and the webhook's contract harness.
3. Smoke tests on the copy: sign-in by magic link, a release page, the player,
   a free download, the board, an admin edit, and a purchase replayed through
   the webhook harness, which stands in for Stripe.
4. Performance: `check:query-plans` and timings of `boardTopicMatching` and
   `searchPublicTrackItems` at real volumes. The test database has a handful
   of rows; the copy has the real ones.
5. The way back, exactly as in section 5. Main's Prisma build is started on
   the reversed copy, its E2E smoke specs pass, and a purchase replayed
   through the old webhook is stored where it can read it.
6. Forward once more, to prove the scripts run twice cleanly after a reverse.

Each step's time is written into the runbook. The owner set no limit on the
window, nor a time of day for it.

### 3.3 What the rehearsal cannot show

A real social sign-in and a real Stripe event need production. They are the
first two smoke tests after the deploy (4.4).

## 4. The switch (#985)

The owner starts every step. Steps 4.1 and 4.2 can happen days before.

### 4.1 Before the window

- The #984 PR into main (maintenance page, webhook pause) is merged and
  deployed. Both are tried in production once, briefly.
- The owner has approved the counts from the rehearsal, and runs `count` on
  production once more in dry-run mode the day before.
- The owner has confirmed the secret and SSM database URLs match.
- Main is merged into `feat/mongoose-switch`. CI on #995 is green.
- Merging is the deploy trigger. Nothing else merges to main during the
  window.

### 4.2 Open the window

1. `maintenance.yml` with `on`: the maintenance page and the webhook pause.
2. Wait one minute. Check the site shows the page and a test delivery from
   the Stripe dashboard gets 503.
3. `mongodump` of production. Restore it into a scratch Docker database,
   mapping the names as in 3.1, check the restore reports the documents
   restored, not 0, and run `count` there to prove the archive is whole.
   Keep the archive until the switch is a week old.

### 4.3 Change the data

1. `count` on production; compare with the day before.
2. `rename --apply`, then `rename` (dry run) to show nothing is left.
3. `clean-up --apply`; keep the file beside the backup.
4. `verify`.
5. `db:indexes`: it should report every index present and create none.

### 4.4 Deploy and check

1. Merge #995. CI runs, then the app deploys, with no step back since the
   site is in maintenance (2.5), and the webhook deploys. Both pass the name
   guard now.
2. Smoke tests through the maintenance page's health exception, then by the
   owner's own browser on a host-file entry or the server's address:
   a social sign-in, a magic link, a release page and its player, a free
   download, the board, an admin edit.
3. No purchase is made: the owner expects none during the switch. The
   webhook is proved by the replay in the rehearsal (3.2) and by the first
   real delivery after reopening, watched in its logs.

### 4.5 Close the window

1. `maintenance.yml` with `off`.
2. If any delivery failed during the window, resend it from the Stripe
   dashboard. The webhook stores each once: it already handles a repeat.
3. Watch the logs (Loki, `module=DATABASE`) and the Lambda's errors for an
   hour.

## 5. The way back

It is used if 4.3 or 4.4 fails and cannot be fixed forward within the window.

1. Maintenance stays on and the webhook stays paused.
2. If clean-up ran: `clean-up restore-removed` with its file.
3. `reverse --apply`, then `count` to compare with 4.3's first count.
4. The Rollback workflow (ADR-0021) to the last Prisma version, with `force`:
   its tripwire always blocks that target, by design.
5. The webhook is redeployed from the last Prisma commit with the manual
   dispatch of `deploy-stripe-webhook.yml` on that ref.
6. Smoke tests as in 4.4, then 4.5.

If the data itself is damaged, restore the backup from 4.2 instead of steps
2 and 3. Anything written after the window opened is lost then, and with the
webhook paused that is nothing.

## 6. Order of work in #984

1. The PR into main: maintenance page, webhook pause, their specs.
2. On the switch branch: `count`, then `rename` and `reverse`, then
   `clean-up` with `restore-removed`, then `verify`. Each comes with its specs
   and ask rules, one commit per script.
3. The seven unused models out of the package.
4. The step back turned off for the switch deploy; the manual scripts
   deleted or guarded.
5. The rehearsal (needs the owner's dump), then the runbook from its notes.
6. `/code-review` of the group, gates, E2E on a production build, push to
   #995, and the counts and timings reported to the owner.

## 7. The owner's decisions (2026-12-22)

1. **Maintenance page**: a static page from nginx, behind a flag file.
2. **Manual deploy scripts**: both deleted.
3. **Window length**: no limit.
4. **Purchases**: none are expected during the switch, so none is made as a
   smoke test.
5. **When**: any time; the owner starts it.
6. **Orphaned bans** (2026-12-21): kept and listed, as purchases are.
7. **Retired collections rows still link to** (2026-12-21): dropped all the
   same, into the removed file.
8. **`scripts/restart-containers.sh`** (2026-12-21): deleted too; it also
   pulls `latest`.
