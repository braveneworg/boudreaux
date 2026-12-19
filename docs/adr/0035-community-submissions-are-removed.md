# ADR-0035: Community submissions are removed

- **Status**: Accepted. The owner asked on 2026-12-19: "Remove the user
  uploaded content feature and any related dependencies that aren't being
  used by other parts of the software", and approved the list of what goes
  and four choices on the same day: the manager role goes, the old addresses
  lead to the message board, the four models go, and stored data is left
  alone.
- **Date**: 2026-12-19

## Context

Community submissions ([ADR-0025](0025-a-submission-is-public-only-in-the-form-an-admin-approved.md))
were a page of user submitted content at `/community/submissions`, with a
form, an owner's list, an approval queue at `/admin/community`, reports
([ADR-0028](0028-a-submission-report-does-not-record-who-filed-it.md)),
views ([ADR-0029](0029-a-view-is-a-row-that-lives-as-long-as-it-counts.md))
and a modal ([ADR-0030](0030-a-submission-opens-in-a-modal-not-a-page.md)).
The message board ([ADR-0032](0032-the-community-is-a-message-board-that-polls.md))
took `/community`, and a board message now carries video and audio itself
([ADR-0034](0034-a-board-message-carries-one-re-encoded-video-or-audio-file.md)).

## Decision

**The submissions feature is removed: its pages, routes, actions, services,
repositories, emails, scheduled jobs and specs. What the board's
attachments share with it stays.**

- **What stays.** The isolated re-encoder
  ([ADR-0026](0026-user-files-are-decoded-only-in-an-isolated-lambda.md)),
  the attachment store and its CDN rule
  ([ADR-0027](0027-an-attachment-reaches-the-cdn-only-while-its-submission-is-approved.md)),
  the upload agreement, the daily upload allowance, and the configuration
  names they read (`SUBMISSION_UPLOADS_BUCKET`,
  `SUBMISSION_REENCODER_LAMBDA_NAME`, the `media/submissions/` prefix).
  Renaming those is infrastructure work with nothing to gain for a reader.
  What survives in modules named for submissions was moved into the board's
  modules or pruned to what the board calls.
- **The old addresses lead to the board.** `/community/submissions` and
  everything under it, the addresses submissions had before
  (`/community/<id>`, `/community/<id>/edit`, `/community/submit`,
  `/community/mine`) and `/community` with the old query (`?submission=`,
  `?user=`) answer a 308 to `/community`. Links to them are in sent emails
  and shared posts.
- **The manager role is retired.** It existed so that someone other than an
  admin could approve submissions. The approver section's own route group,
  the `'approver'` gate access and the managers screen go with it, and the
  board's admin pages move under the admin layout, which admits admins
  alone. An account whose stored role is still `manager` is an ordinary
  user. `/admin/community` opens on the board moderators.
- **The schema goes one version later.** The four models
  (`Submission`, `SubmissionReport`, `SubmissionViewEvent`,
  `SubmissionAttachment`) and their enums stay in `schema.prisma` in this
  version, because a version may not stop writing a shape and remove it at
  once (`prisma/AGENTS.md`, expand then contract). The next version removes
  them. _Shipped 2026-12-19, in the version after v4.504.0, with the E2E
  helpers for the view events; the collections were left in place._
- **Stored data is left alone.** The collections and the files in the
  buckets are not deleted by a code change. Deleting them is a separate,
  deliberate step for the owner.

## Considered options

- **Keep submissions beside the board.** Two places to post files, with two
  approval flows, for one community.
- **Answer the old addresses 404.** Every link in a sent email would break
  without saying where the community went.
- **Keep the manager role for the board.** A board moderator is the board's
  own role (ADR-0032); a second site role that reaches one admin section
  would have nothing left to do.

## Consequences

- ADR-0025, ADR-0028, ADR-0029 and ADR-0030 are superseded by this record.
  ADR-0026 and ADR-0027 still hold, for the board's attachments.
- The next version removes the four models and their enums, and the E2E
  helpers that clean and index the view events.
- The re-encode Lambda keeps its image branch, which only submissions used:
  the board refuses images before an upload starts. Removing it is a change
  to the Lambda's own stack, left for when that stack next changes.
- A submission re-encode still running when this version deploys calls back
  to an address that no longer exists and gets a 404; the Lambda gives up,
  and nothing waits for it.
- Nothing emails a submission's owner or an approver any more, and the three
  hourly jobs (overdue reminder, report contact erasure, view prune) stop. A
  report contact email still stored is no longer erased after 90 days; it
  goes when the owner deletes the stored data.
