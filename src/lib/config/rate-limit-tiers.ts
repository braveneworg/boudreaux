/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { rateLimit } from '@/lib/utils/rate-limit';

/** Standard public endpoints — 30 requests per minute */
export const publicLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const PUBLIC_LIMIT = 30;

/** Search endpoints — 15 requests per minute */
export const searchLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const SEARCH_LIMIT = 15;

/** Health endpoint — 10 requests per minute */
export const healthLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const HEALTH_LIMIT = 10;

/** Download endpoints — 10 requests per minute */
export const downloadLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const DOWNLOAD_LIMIT = 10;

/** Polling endpoints — 20 requests per minute */
export const pollingLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const POLLING_LIMIT = 20;

/** Client error reports — 5 requests per minute */
export const clientErrorLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const CLIENT_ERROR_LIMIT = 5;

/**
 * Bio-generation completion callback (server-to-server) — 20 requests per minute.
 * One legitimate POST per dispatched job; the modest cap absorbs Lambda retries
 * while blunting a flood of forged completion callbacks.
 */
export const bioCallbackLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const BIO_CALLBACK_LIMIT = 20;

/**
 * Bio-generation progress channel (server-to-server) — 60 requests per minute.
 * A single run POSTs one checkpoint per stage (~11 stages), so the higher cap
 * absorbs the stage cadence plus Lambda retries while still blunting a flood of
 * forged progress POSTs. Verify-only — it never claims the job token.
 */
export const bioProgressLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const BIO_PROGRESS_LIMIT = 60;

/** Link-preview unfurl (admin bio editor) — 30 requests per minute. */
export const linkPreviewLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const LINK_PREVIEW_LIMIT = 30;

/** User-keyed presigned-URL minting for playlist covers — 10 requests per minute. */
export const playlistCoverUploadLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const PLAYLIST_COVER_UPLOAD_LIMIT = 10;

/**
 * User-keyed presigned-URL minting for submission attachments — 60 requests
 * per minute. One request per file, and a submission holds at most ten, so
 * this is several submissions' worth of files a minute.
 */
export const attachmentUploadLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const ATTACHMENT_UPLOAD_LIMIT = 60;

/**
 * Address-keyed attempts to file a submission report — 10 requests per
 * minute. The action needs no account, and each attempt costs a session read
 * and a verification call; this stands in front of both. The limits on what
 * a reporter may file are the report service's.
 */
export const submissionReportAttemptLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const SUBMISSION_REPORT_ATTEMPT_LIMIT = 10;

/**
 * Address-keyed view beacons of an opened submission — 10 requests per
 * minute, the download routes' number. The route takes no account, and each
 * call can resolve a guest identity as a download does; this stands in front
 * of that. A reader opens far fewer submissions a minute than this, and one
 * past it loses a count, never a page.
 */
export const submissionViewLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const SUBMISSION_VIEW_LIMIT = 10;

/**
 * Attachment re-encode completion callback (server-to-server) — 60 requests
 * per minute. One POST per attachment plus Lambda retries; ten attachments
 * can finish together, and their Lambdas may share an egress address.
 */
export const reencodeCallbackLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const REENCODE_CALLBACK_LIMIT = 60;

/**
 * Attachment re-encode progress channel (server-to-server) — 300 requests per
 * minute. A run POSTs at most one checkpoint every three seconds, so ten
 * concurrent runs behind one address stay under it. Verify-only — it never
 * claims the job token.
 */
export const reencodeProgressLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const REENCODE_PROGRESS_LIMIT = 300;

/**
 * Video-enrichment completion callback (server-to-server) — 20 requests per
 * minute. One legitimate POST per dispatched job; the modest cap absorbs
 * Lambda retries while blunting a flood of forged completion callbacks.
 */
export const videoEnrichmentCallbackLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const VIDEO_ENRICHMENT_CALLBACK_LIMIT = 20;

/**
 * Video-enrichment progress channel (server-to-server) — 60 requests per
 * minute. A run POSTs one checkpoint per stage (5 stages), so the higher cap
 * absorbs the cadence plus Lambda retries. Verify-only — it never claims the
 * job token.
 */
export const videoEnrichmentProgressLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const VIDEO_ENRICHMENT_PROGRESS_LIMIT = 60;

/**
 * Video probe prefill (admin video form) — 10 requests per minute.
 * ffprobe spawns a child process per call, making this endpoint expensive;
 * the low cap prevents accidental or deliberate process storms.
 */
export const videoProbePrefillLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const VIDEO_PROBE_PREFILL_LIMIT = 10;

/**
 * Artist name lookup (admin video form review) — 20 requests per minute.
 * Serves the artist-review UI that checks parsed names against the DB;
 * the moderate cap absorbs batch checks (up to 20 names per request)
 * while blunting any accidental polling storms.
 */
export const artistNameLookupLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const ARTIST_NAME_LOOKUP_LIMIT = 20;

/**
 * Genre/tag vocabulary search (admin artist form) — 30 requests per minute.
 * Its own tier rather than a share of `producerSearchLimiter`: tiers are
 * per-feature so one noisy combobox cannot lock an admin out of another. The
 * slightly higher cap reflects a dropdown that also fires on open, before a
 * single keystroke.
 */
export const artistVocabularyLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const ARTIST_VOCABULARY_LIMIT = 30;

/** Producer name search (admin video form) — 20 requests per minute. */
export const producerSearchLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const PRODUCER_SEARCH_LIMIT = 20;

/**
 * Release-date web lookup (admin video form) — 10 requests per minute.
 * Each call fans out to Serper + Gemini via the Lambda, so the low cap
 * prevents accidental or deliberate cost storms.
 */
export const releaseDateLookupLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const RELEASE_DATE_LOOKUP_LIMIT = 10;

/**
 * Description web synthesis (admin release form's blurb) — 5 requests per
 * minute. The most expensive lookup: three Serper searches, up to two Jina
 * page reads, and a Gemini call per press, so the cap sits below the
 * release-date lookup's. (Video descriptions have no sync route — they come
 * only from the async enrichment run.)
 */
export const descriptionLookupLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const DESCRIPTION_LOOKUP_LIMIT = 5;

/**
 * Message board reads — 300 requests per minute. A reader with a topic open
 * asks for its messages every ten seconds and for the topic list, the
 * topic's header and their own counts every thirty: 12 a minute, 18 with a
 * thread open, one more per interval for each further page scrolled to. In
 * a topic that keeps changing the event stream has the messages read every
 * five seconds: 18 a minute, 30 with a thread. The limit is per address,
 * sized for those who share one (a venue's Wi-Fi, a household, a carrier's
 * gateway): about twenty-five at rest, sixteen in such a topic. One past it
 * is not shut out: their lists stop refreshing until the minute turns. The
 * search has the search tier. `rate-limit-tiers.spec.ts` ties the numbers.
 */
export const boardReadLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const BOARD_READ_LIMIT = 300;

/**
 * Message board writes — 60 a minute per member, across starting a topic,
 * posting, voting, opening the announcements and a moderator's decisions.
 * Posting and starting a topic have tighter limits of their own, counted in
 * the database; this one stops a loop of votes, each of which rewrites the
 * message it is cast on. Keyed by the member's id, not their address.
 */
export const boardActionLimiter = rateLimit({
  interval: 60 * 1000,
  uniqueTokenPerInterval: 500,
});
export const BOARD_ACTION_LIMIT = 60;
