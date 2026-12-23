<!--
This Source Code Form is subject to the terms of the Mozilla Public
License, v. 2.0. If a copy of the MPL was not distributed with this
file, You can obtain one at https://mozilla.org/MPL/2.0/.
-->

# Runbook: the Mongoose switch (#985)

Every command of the switch, in order. For each step: what to check before
moving on, and how long the step took in the rehearsal. Background and
reasons are in
[`docs/auto-generated/2026-12-21-mongoose-switch-plan.md`](../auto-generated/2026-12-21-mongoose-switch-plan.md)
(sections 4 and 5 there are this runbook's source) and ADR-0036.

## The rehearsal this is written from

Rehearsed on 2026-12-22 on a copy of production restored into the Docker
Mongo as `boudreaux-rehearsal`. It held 2,199 documents in 68 collections,
about 1.4 MB of data. Since the copy is production, the timings below are
production-sized.

| Run           | Result                                                                                                                                                          |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Forward       | Every step passed. The branch's production build passed the smoke checks below. The webhook harness replayed 20 purchase and refund cases.                      |
| Way back      | The removed items were put back, and the renames reversed. A new `count` matched the first one line for line. Main's Prisma build passed the same smoke checks. |
| Forward again | Every step passed again, with the same counts. Each dry run afterwards found nothing left to do.                                                                |

The smoke checks ran signed in as an admin through a temporary session,
which was deleted afterwards:

- the home page;
- a release page, and its player loading the audio;
- the board, with its topics;
- the admin page;
- an admin edit saved and then put back.

No page or server errors appeared.

The rehearsal did not cover these:

- **Magic-link sign-in and a free download.** They need the live mail and
  file services, so they are smoke tests after the deploy (step 4).
- **A social sign-in and a real Stripe event.** They need production (step 4).
- **`check:query-plans`, and timings of `boardTopicMatching` and
  `searchPublicTrackItems`.** The query-plan check's guard takes only the
  E2E database, and the two searches were not timed. At 2,199 documents
  the board and the release pages loaded at once.
- **Main's E2E specs.** They run only on `boudreaux-e2e` with their own
  seed, so main's build was checked with the same browser checks as the
  branch's.
- **Replaying a purchase through the old webhook on the reversed copy.**
  This was not done. The way back redeploys the last Prisma webhook, which
  is what production ran until the switch.

## Conventions

- Run every command from a checkout of `feat/mongoose-switch`: the switch
  scripts exist only there until #995 merges.
- You run every command yourself, in your own terminal, never through an
  agent. Keep the production URL out of the shell history and out of the
  environment: read it into an unexported shell variable once, then prefix
  each command with it, so every line shows which database it writes to:

  ```zsh
  read -rs 'PROD_URL?Production URL: '; echo
  ```

  Paste the URL at the prompt and press Enter; nothing is echoed.

  Never `export` it. A value already in the environment wins over `.env*`
  for every later command, including tests.

- The commands are written for zsh, the macOS shell. Interactive zsh reads
  `#` as text, not as a comment, so no command here carries one: paste
  each as it stands.
- Keep the switch files in a new folder outside every git checkout. They
  hold members' personal data:

  ```zsh
  mkdir -m 700 ~/boudreaux-switch
  ```

- Every write command has a dry run without `--apply`. Each step below
  says which output to compare.

## The Maintenance workflow

One manual workflow, `.github/workflows/maintenance.yml` (**Actions →
Maintenance**), closes the site and pauses the Stripe webhook, and opens
both again. Steps 1.1, 2.1 and 5.1 run it.

### What a run does

With `state` **`on`**, in this order:

1. It checks that `allow_ip`, if given, is an IP address. If not, the run
   stops here and nothing has changed.
2. It sets the SSM parameter `/fakefour/stripe/webhook-paused` to `true`.
   From then on, the webhook answers every Stripe delivery with 503, and
   Stripe delivers it again later, for up to three days.
3. Over SSH, it removes any address an earlier run let through. It writes
   your address, if given, and creates the flag file
   `~/boudreaux/maintenance/on` on the host.
4. It waits one minute: the webhook reads the parameter at most once a
   minute.
5. It checks that the home page answers 503 and `/api/health` answers 200.
   The run fails if either does not.

With `state` **`off`**, it sets the parameter to `false`, removes the flag
and every address, and checks that the home page and `/api/health` both
answer 200. It does not wait: the webhook takes deliveries again within a
minute of the run.

nginx looks for the flag on every request, so nothing is reloaded or
deployed. A deploy keeps the flag, because it lives on the host, outside
the containers. While it is on:

- visitors get the maintenance page, with status 503;
- `/api/health`, `/health`, Let's Encrypt, Grafana and your address
  still pass.

Two runs never overlap: a second one waits for the first to finish.

### Your address

The site has no IPv6 address, so nginx sees your IPv4 address. Get it on
the machine and network you will test from, with any VPN as it will be:

```zsh
curl -4 -s https://api.ipify.org; echo
```

A run lets one address through. Each `on` run replaces the one before, so
if your address changes during the window (a new network, a router
restart), run `on` again with the new one. Running `on` again changes
nothing else.

### Run it

In GitHub: **Actions → Maintenance → Run workflow**. Choose branch `main`,
pick the `state`, fill in `allow_ip` for `on`, then **Run workflow**.

Or from a terminal:

To close the site and the webhook, letting your own address through:

```zsh
gh workflow run maintenance.yml --repo braveneworg/boudreaux --ref main \
  -f state=on -f allow_ip="$(curl -4 -s https://api.ipify.org)"
```

To open both again:

```zsh
gh workflow run maintenance.yml --repo braveneworg/boudreaux --ref main -f state=off
```

To follow the newest run to its end (give GitHub a few seconds to list
it first):

```zsh
gh run watch --repo braveneworg/boudreaux --exit-status \
  "$(gh run list --repo braveneworg/boudreaux --workflow maintenance.yml \
      --limit 1 --json databaseId -q '.[0].databaseId')"
```

### Check it yourself

- **The site:** from your address, it works as usual. From any other
  network, for example a phone with Wi-Fi off, you see the maintenance
  page. After `off`, both see the site.
- **The webhook:** read the parameter. It is not a secret, and reading it
  needs `ssm:GetParameter`:

  ```zsh
  aws ssm get-parameter --region us-east-1 \
    --name /fakefour/stripe/webhook-paused --query Parameter.Value --output text
  ```

  It prints `true` while paused and `false` after `off`. Deliveries Stripe
  tried while it was paused show as failed (503) in the Stripe Dashboard,
  under the endpoint's event deliveries.

### If a run fails

The run's log names the step that failed.

| Failed step                                   | State left behind                                                           | What to do                                                                                                                                                     |
| --------------------------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Check the address to let through              | Nothing changed.                                                            | Fix `allow_ip` and run again.                                                                                                                                  |
| Pause or resume the Stripe webhook            | Nothing changed.                                                            | The deploy role lacks `ssm:PutParameter` (step 1.1).                                                                                                           |
| Set or clear the maintenance flag on the host | The webhook is paused (`on`) or resumed (`off`), but the site is unchanged. | Run the same state again. If the host stays out of reach, run `off` to resume the webhook, and stop. Nothing a buyer does is lost while the webhook is paused. |
| Check the site answers as asked               | Both changes made.                                                          | Read the two codes the step printed. Wait a minute and run the same state again. If it fails again, run `off` and stop.                                        |

### Afterwards: your address is public

The repository is public, so anyone can read the `on` run's log. The log
shows your address, both as the input and in the flag listing printed from
the host. When the window has closed, delete that run: open its **⋯** menu,
choose **Delete workflow run**, or run this with `12345678901` replaced by
the number at the end of the run's address:

```zsh
gh run delete 12345678901 --repo braveneworg/boudreaux
```

## 1. Before the window (days ahead)

| #   | Do                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Check before moving on                                                                                                                                                                                                                                                   |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1.1 | Grant the deploy role `ssm:PutParameter` on `/fakefour/stripe/webhook-paused`. Then try the [Maintenance workflow](#the-maintenance-workflow): `on` with your address, then `off`.                                                                                                                                                                                                                                                                                          | With `on`, the site shows the maintenance page, and you get past it from your address. The parameter reads `true`. With `off`, the site is back and the parameter reads `false`. Delete the `on` run afterwards.                                                         |
| 1.2 | Confirm the repository secret `DATABASE_URL` and SSM `/fakefour/database-url` name the same database, without printing either. GitHub never shows a secret back, so compare each with the value you keep: `aws ssm get-parameter --name /fakefour/database-url --with-decryption --query Parameter.Value --output text \| tr -d '\n' \| shasum -a 256` against `printf '%s' "$PROD_URL" \| shasum -a 256`, and set the repository secret again from that value if in doubt. | The two hashes match.                                                                                                                                                                                                                                                    |
| 1.3 | After #1000 and #1001 are merged (the restore that fails on 0 documents, the dump that hides its password), merge main into `feat/mongoose-switch`.                                                                                                                                                                                                                                                                                                                         | CI on #995 is green.                                                                                                                                                                                                                                                     |
| 1.4 | The day before: `DATABASE_URL="$PROD_URL" pnpm run switch:count --save ~/boudreaux-switch/count-day-before.json`                                                                                                                                                                                                                                                                                                                                                            | The counts are those you approved: 47 to rename, 1 link to clear, 54 fields to unset, 7 empty retired collections, no rows. Anything new is a question for the plan before the window. `--save` refuses a file that exists: name a new one for a second run. Took 0.5 s. |

Nothing else merges to main from here until the window closes: merging is
the deploy trigger.

## 2. Open the window

| #   | Do                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Check before moving on                                                                                                                                                                                                                                                 |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2.1 | [Maintenance workflow](#the-maintenance-workflow): `state` `on`, `allow_ip` your public IPv4 address.                                                                                                                                                                                                                                                                                                                                                            | The run is green. It has already waited the minute the webhook needs, and checked the home page (503) and `/api/health` (200).                                                                                                                                         |
| 2.2 | [Check it yourself](#check-it-yourself).                                                                                                                                                                                                                                                                                                                                                                                                                         | Another network sees the maintenance page while you see the site. The parameter reads `true`.                                                                                                                                                                          |
| 2.3 | Back up production: `DATABASE_URL="$PROD_URL" pnpm run mongo:dump ~/boudreaux-switch/before-switch.archive`                                                                                                                                                                                                                                                                                                                                                      | It exits 0. On a failed connection it now exits 1 without printing the password (#1001).                                                                                                                                                                               |
| 2.4 | Prove the archive is whole. Restore it into a scratch Docker database, mapping the names (`pnpm run e2e:docker:up` first):<br>`mongorestore --uri='mongodb://localhost:27018/?replicaSet=rs0' --archive="$HOME/boudreaux-switch/before-switch.archive" --gzip --drop --nsFrom='<production database name>.*' --nsTo='boudreaux-switch-backup.*'`<br>Then `DATABASE_URL='mongodb://localhost:27018/boudreaux-switch-backup?replicaSet=rs0' pnpm run switch:count` | The restore's last line reports the documents restored, **not 0** (2,199 in the rehearsal). Without `--nsFrom`/`--nsTo`, it restores nothing and still exits 0. The count matches 1.4, apart from rows written since. Keep the archive until the switch is a week old. |

## 3. Change the data

| #   | Do                                                                                                                                            | Check before moving on                                                                                                                                                                                                                 | Rehearsal |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| 3.1 | `DATABASE_URL="$PROD_URL" pnpm run switch:count --save ~/boudreaux-switch/count-before.json`                                                  | Same as 1.4, apart from rows written since. The file must be new.                                                                                                                                                                      | 0.5 s     |
| 3.2 | `DATABASE_URL="$PROD_URL" pnpm run switch:rename --apply`                                                                                     | `Renamed 47 collections.`                                                                                                                                                                                                              | 0.4–0.6 s |
| 3.3 | `DATABASE_URL="$PROD_URL" pnpm run switch:rename`                                                                                             | `Nothing left to rename: 47 already done.`                                                                                                                                                                                             | 0.3 s     |
| 3.4 | `DATABASE_URL="$PROD_URL" pnpm run switch:clean-up` (dry run)                                                                                 | The counts of 1.4: rows 0, links 1, fields 54, collections 7.                                                                                                                                                                          | 0.4 s     |
| 3.5 | `DATABASE_URL="$PROD_URL" pnpm run switch:clean-up --apply --file ~/boudreaux-switch/removed.jsonl.gz`                                        | `Removed: rows 0, fields 54, links 1, collections 7.` The file must be new: the command refuses one that exists. Keep it beside the archive.                                                                                           | 0.4–0.5 s |
| 3.6 | `DATABASE_URL="$PROD_URL" pnpm run switch:verify --before ~/boudreaux-switch/count-before.json --removed ~/boudreaux-switch/removed.jsonl.gz` | Exactly these five lines: `Counts: as expected` / `Old names left: none` / `Retired collections left: none` / `Indexes that would be dropped: none` / `Indexes the next deploy creates: 0`. It exits 1 on any difference and names it. | 0.4 s     |
| 3.7 | `DATABASE_URL="$PROD_URL" pnpm run db:indexes`                                                                                                | `Created 0 index(es).`                                                                                                                                                                                                                 | 0.3 s     |

If any step fails and cannot be fixed forward, go to section 6.

Seven old collections were not in the switch's lists: `ArtistGroup`,
`Group`, `Notification`, `ReleaseTrack`, `TourHeadliner`, `TrackArtist`
and `VerificationToken`. The switch left them as they were. Nothing reads
them, and [section 7](#7-afterwards-drop-what-prisma-left-behind) drops
them. Until it runs, `switch:verify` lists any of them still stored under
`Retired collections left`.

## 4. Deploy and check

| #   | Do                                                                                                                                                                                         | Check before moving on                                                                                                                                                                                                                                                                                                                   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4.1 | Merge #995.                                                                                                                                                                                | Three runs start. The webhook deploy (`deploy-stripe-webhook.yml`) starts at the merge, alongside CI, and does not wait for it. The app deploy waits for CI. All three green. While the site is in maintenance, a failed health check does not step back to the old images: the run goes red and the site stays on the maintenance page. |
| 4.2 | Check `/api/health` from anywhere.                                                                                                                                                         | `"database":"connected"`.                                                                                                                                                                                                                                                                                                                |
| 4.3 | From the address in `allow_ip`, smoke-test the site: a social sign-in, a magic link, a release page and its player, a free download, the board, an admin edit (save it, then put it back). | Each works. These are the checks the rehearsal could not make.                                                                                                                                                                                                                                                                           |

No purchase is made. The webhook was proved by the replay in the rehearsal,
and is proved again by the first real delivery after the window, in step 5.3.

## 5. Close the window

| #   | Do                                                                                                    | Check                                                                                                                          |
| --- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 5.1 | [Maintenance workflow](#the-maintenance-workflow): `state` `off`.                                     | The run is green. The site is open to everyone, and the parameter reads `false`; the webhook takes deliveries within a minute. |
| 5.2 | In the Stripe dashboard, resend any delivery that failed during the window.                           | Each succeeds. The webhook stores a repeat only once.                                                                          |
| 5.3 | Watch for an hour: Loki `module=DATABASE`, and the webhook Lambda's errors.                           | Nothing new.                                                                                                                   |
| 5.4 | `unset PROD_URL`, and close the terminal.                                                             | —                                                                                                                              |
| 5.5 | Delete the `on` run of 2.1, whose log shows your address ([why](#afterwards-your-address-is-public)). | —                                                                                                                              |
| 5.6 | After a week: delete `~/boudreaux-switch/` and the `boudreaux-switch-backup` Docker database.         | —                                                                                                                              |

## 6. The way back

Use it if section 3 or 4 fails and cannot be fixed forward within the
window. Maintenance stays on and the webhook stays paused throughout.

| #   | Do                                                                                                                                                                            | Check before moving on                                                                                                             | Rehearsal                          |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| 6.1 | Only if 3.5 ran: `DATABASE_URL="$PROD_URL" pnpm run switch:restore-removed --file ~/boudreaux-switch/removed.jsonl.gz` (dry run), then the same with `--apply`                | The dry run lists what the file holds. The apply ends with `Put back what was missing: rows 0, fields 54, links 1, collections 7.` | 0.4 s                              |
| 6.2 | `DATABASE_URL="$PROD_URL" pnpm run switch:reverse --apply`                                                                                                                    | `Renamed back 47 collections.`                                                                                                     | 0.3 s                              |
| 6.3 | `DATABASE_URL="$PROD_URL" pnpm run switch:count`                                                                                                                              | It reads like 3.1's count. In the rehearsal they matched line for line.                                                            | not timed; other counts took 0.5 s |
| 6.4 | **Rollback** workflow to the last Prisma version, with `force`: its tripwire always blocks that target, by design (ADR-0021).                                                 | The run is green; `/api/health` reports the database connected.                                                                    |
| 6.5 | Run **Deploy Stripe Webhook** manually on the same version's tag: `gh workflow run deploy-stripe-webhook.yml --ref vX.Y.Z`. A manual run takes a branch or tag, not a commit. | The run is green.                                                                                                                  |
| 6.6 | Smoke tests as in 4.3, then section 5.                                                                                                                                        | —                                                                                                                                  |

If the data itself is damaged, restore the archive from 2.3 in place of
6.1 and 6.3. This path was not rehearsed.

1. If 3.2 ran, run 6.2 first. The restore's `--drop` replaces only the
   collections in the archive, which hold the old names. Collections under
   the new names would survive beside them, and a later `switch:rename`
   refuses while any collection holds documents under both names.
2. Restore:

   ```zsh
   DATABASE_URL="$PROD_URL" pnpm run mongo:restore ~/boudreaux-switch/before-switch.archive
   ```

   The archive keeps production's own database name, so this restore needs
   no name mapping. It fails if it restores 0 documents (#1000).

3. `DATABASE_URL="$PROD_URL" pnpm run switch:count`. It must read like 3.1's
   count, as after any restore.

Anything written after the window opened is lost, and with the site closed
and the webhook paused, that is nothing.

## 7. Afterwards: drop what Prisma left behind

The seven collections named at the end of section 3 belong to no model,
and nothing in the code reads them. `VerificationToken` held the old
sign-in tokens; better-auth keeps its own in `verifications`. Clean-up
drops them and keeps every document and index in a new file, which puts
them back if needed. Nothing reads them, so no maintenance window is
needed.

Run these from a checkout of `main` that holds the change, with
`PROD_URL` read as in [Conventions](#conventions).

| #   | Do                                                                                                       | Check before moving on                                                                                                                                                                                                                                            |
| --- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 7.1 | `mkdir -p -m 700 ~/boudreaux-switch`                                                                     | —                                                                                                                                                                                                                                                                 |
| 7.2 | `DATABASE_URL="$PROD_URL" pnpm run switch:clean-up` (dry run)                                            | `Rows: 0`, `Links set to null: 0`, `Fields unset: 0`, and `Retired collections dropped:` lists only the seven, each with its documents. `Orphaned rows kept:` may be above 0: those rows are listed, never removed. Anything else is a question before you go on. |
| 7.3 | `DATABASE_URL="$PROD_URL" pnpm run switch:clean-up --apply --file ~/boudreaux-switch/leftovers.jsonl.gz` | `Removed: rows 0, fields 0, links 0, collections` and the count 7.2 listed. The file must be new: the command refuses one that exists. Keep it with the switch archive.                                                                                           |
| 7.4 | `DATABASE_URL="$PROD_URL" pnpm run switch:clean-up`                                                      | `Retired collections dropped: 0`.                                                                                                                                                                                                                                 |
| 7.5 | `unset PROD_URL`                                                                                         | —                                                                                                                                                                                                                                                                 |

To put them back: `DATABASE_URL="$PROD_URL" pnpm run switch:restore-removed --file ~/boudreaux-switch/leftovers.jsonl.gz`
(dry run), then the same with `--apply`. It recreates each collection
with its documents and indexes.
