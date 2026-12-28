# ADR-0042: The board bot runs the site unchanged on one machine

- **Status**: Proposed. The owner asked on 2026-12-27 for a bot that fills
  the message board through the browser, and approved what it posts, who
  posts it and that it may write to the live database. How it does so is
  this record's choice; merging the change that carries it accepts it.
- **Date**: 2026-12-27

## Context

The bot has 44 members start topics, post, answer, vote and moderate as
people would: on the board's own pages, in a browser. The live site cannot
be used for that. It limits what one address may do in a minute, asks
Cloudflare whether each visitor is a person, and writes emails.

`E2E_MODE` turns those off, but it also swaps the stores of pictures and
clips for stand-ins that show a fixed picture, so nothing the bots uploaded
would be seen. It exists to test the site and must never reach live data.

Two rules stand in the way as well. Nothing on a developer's machine writes
to a live database, and a user's file is decoded only in the re-encode
Lambda ([ADR-0026](0026-user-files-are-decoded-only-in-an-isolated-lambda.md)).
That Lambda reports to the live site, which knows nothing of a copy.

## Decision

**The bot builds the site as it is, runs that build on its own machine, and
puts something else in the place of what is around it.**

- **The site has no switch for the bot.** No line of it asks whether a bot
  is there. What the bot needs different is set from outside: the address
  each bot comes from, Cloudflare's own test keys, and
  `AWS_ENDPOINT_URL_*`, which the AWS SDK reads itself.
- **A stand-in on the same machine answers for SES, SNS and Lambda.** It
  takes emails and texts and sends none, so no address of a member can get
  one.
- **Pictures and clips are re-encoded there, by the Lambda's own code.**
  This is an exception to ADR-0026, and a narrow one: every file is one the
  bot has made itself. No file from a stranger is ever decoded this way.
- **A run is on Docker unless `--live` is given.** Then the board of the
  database must be the one the live site shows, and the operator types a
  sentence. Without `--live`, a database that holds the live board is
  refused. It is the one exception to the rule that only Docker is written
  to from a developer's machine, and `AGENTS.md` names it.
- **What only the script can do, it does in the database**: storing the
  bots' accounts, making one of them the admin, reading their sign-in links
  and dating what they post. The site stamps everything with the present, and
  a year of messages cannot be posted in an hour any other way.
- **Every run is planned from what the database holds.** One that stops is
  started again and does the rest.
- **Nothing is left open.** After a run every bot is signed out, and none is
  an admin or a moderator. That holds for one that fails or is interrupted.

## Alternatives considered

- **Writing the messages to the database directly.** Faster, and it would
  prove nothing: the owner wants the board's own forms, checks, counts and
  moderation to have made what is on it.
- **`E2E_MODE` with a switch for real storage.** The site would carry code
  for the bot's sake, in the one mode that must stay away from live data.
- **Driving the live site.** Its limits are made for one person at one
  address, not for 44, and lifting them would lift them for everyone.

## Consequences

- The bot tests the real board. A changed button or form breaks it, as it
  breaks an E2E test, but no CI job runs it.
- The re-encoder's code runs from its own folder and needs its own
  dependencies installed.
- In AWS the Lambda writes a copy with a role of its own, and the uploads
  bucket's policy does not let the site do it. Here the site's key has to. A
  live run tries that with a file of one byte before it writes anything, and
  stops when it is refused.
- What the bots post is told apart by their addresses, which end in
  `@board-bot.invalid`. `board:bot:clear` finds it by that alone, and leaves
  whatever a member has built on.
