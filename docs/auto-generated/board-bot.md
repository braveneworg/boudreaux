# The board bot

Fills the message board with a year of topics and messages by 44 bots, and
films it. The bots use the board's own pages in Google Chrome. Why it works
the way it does is in
[ADR-0042](../adr/0042-the-board-bot-runs-the-site-unchanged-on-one-machine.md).

| Command                    | What it does                                                   |
| -------------------------- | -------------------------------------------------------------- |
| `pnpm run board:bot`       | Brings the board up to 10,000 threads, or as many as asked for |
| `pnpm run board:bot:clear` | Counts what the bots made, asks, and deletes it                |

Both work on a database in Docker. Only `--live` takes them to the live one.
A full run on Docker takes about an hour, and clearing a full board a minute.

## What you need

- Google Chrome, Docker, and `ffmpeg` for filming (`brew install ffmpeg`).
- The re-encoder's dependencies: `cd submission-reencoder && pnpm install`.
- For Docker, a MongoDB on `localhost:27018`: `pnpm run e2e:docker:up`. The
  bot uses a database of its own there, `boudreaux-board-bot`.
- For `--live`, a `.env.local` or `.env` with `DATABASE_URL`, `AWS_REGION`,
  `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_S3_BUCKET_NAME` (or
  `S3_BUCKET`) and `SUBMISSION_UPLOADS_BUCKET`. The bot reads the files
  itself, and names a setting that is missing without showing any value.

## Options

| Option         | For   | Meaning                                                     |
| -------------- | ----- | ----------------------------------------------------------- |
| `--threads N`  | fill  | As many threads as this, up to 10,000                       |
| `--film`       | both  | Films clips. Not with `--live`                              |
| `--keep-build` | both  | Uses the build that is there. Leave it out after a change   |
| `--live`       | both  | On the live database and storage. Asks for a sentence first |
| `--yes`        | clear | Does not ask. Not with `--live`                             |

## A live run

1. Try it on Docker first, and look at what it wrote and filmed.
2. Back the live database up, to a file outside the repository:
   `pnpm run mongo:dump <file>`.
3. `pnpm run board:bot --live`. It compares the database with the board
   the live site shows and stops when they are not the same. It also stops
   when one of the 33 clips has not been filmed. Then it asks you to type
   `fill the live board`.
4. It writes a file of one byte wherever a picture goes, and deletes it. The
   site's key may not be allowed to write to `copies/`: see below.
5. It ends with a count and a check of every date. Anything missing or wrong
   is named.

Ctrl-C ends a run cleanly, whenever it comes. Wait for `The board bot
stopped`: until then the bots are being signed out and lose their roles. The
message a bot was writing may keep the day it was posted. The same command
goes on from there. After a crash or a power cut run it again too, for a bot
may still be a moderator.

To take everything back: `pnpm run board:bot:clear --live`. It asks you to
type `delete them`.

## What it writes

- **44 topics**, one in each category, and up to **10,000 threads** in them:
  a thread is a message that starts one. Some 3,000 replies and 8,000 votes
  come on top.
- About 475 threads have a link and 200 a drawn picture. Moderators approve
  the ones that wait, and remove the 25 that are advertisements.
- The clips in `~/Movies/boudreaux-board-bot`, each with a message of a
  super user's.
- Dates over the last twelve months. The clips keep the day they were posted.

The bots' names end in `-bot` and their addresses in `@board-bot.invalid`,
where no email can arrive. They never post in, vote on or report anything of
a member's.

## What clearing leaves

Only what a member built on, up to the moment it would be deleted: a thread
they answered, the topic they wrote in, and the accounts of the bots whose
words those are. Members' votes on a bot's
message go with the message. Files go from both buckets. The CDN may show a
picture for as long as it keeps it.

## The clips

`--film` makes the clips that are not in `~/Movies/boudreaux-board-bot` yet:
31 scenes on the full board, and a time-lapse of the filling when the board
was empty at the start. `board:bot:clear --film` makes the last one, of the
clearing. To film a clip again, delete its file. What the bots do on film
is taken off the board once the clip is made. The pictures of three scenes
stay behind in `.next/board-bot-files`, on this machine only.

They are 20 to 60 seconds long, 3 MB at most, at 1280x720 for a computer and
750x1334 for an iPhone SE. Cloudflare's box is hidden on the sign-in page,
since its test key makes it say that it is one.

The scenes are in `scripts/board-bot/film/scenes`.

## When it stops

| It says                                | Do this                                                   |
| -------------------------------------- | --------------------------------------------------------- |
| `Not every bot could sign in`          | Cloudflare did not answer. Run it again                   |
| `already running on this machine`      | Another run is going. Wait for it, or stop it with Ctrl-C |
| `8 in a row failed`                    | Read the reason under it, and `.next/board-bot-site.log`  |
| `This is the live database`            | The database holds the live board. Leave it alone         |
| `The database in the env file is not…` | `DATABASE_URL` is not the live site's                     |
| `The live board could not be read`     | The live site did not answer. Try later                   |
| `Film these on Docker first`           | Run it on Docker with `--film`, then try again            |
| `The key in the env file may not…`     | See the next section                                      |
| `Missing: …` at the end                | Run it again: it does the rest                            |
| `Wrong: …` at the end                  | A date breaks a rule. Keep the output and look into it    |

## When the key may not write the copies

On AWS only the re-encode Lambda writes to `copies/` in the uploads bucket.
The bot re-encodes on this machine, with the site's key, and the bucket's
policy lets that key read and delete there but not write. Unless the key has
a wider policy of its own, the bot stops before it writes anything.

To let it, add `s3:PutObject` to the statement `AppCopies` of that bucket's
policy in the AWS console for as long as the bot runs, and take it out
afterwards. `submission-reencoder/template.yaml` has the policy as it should
be, and stays as it is.
