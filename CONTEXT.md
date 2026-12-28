# CONTEXT

The shared vocabulary for this codebase. Terms here are the ones to use in code,
comments, commit messages, and reviews — if a concept has a name in this file,
don't invent a synonym for it.

This file is deliberately small. Every entry below is grounded in code that
exists today; it is a starting point, not a finished ubiquitous language. Add a
term when you name a real concept, not speculatively.

Architectural decisions live in [`docs/adr/`](docs/adr/). Working agreements
live in [`AGENTS.md`](AGENTS.md).

## Failure vocabulary

**DataError** — a data-access or business-rule failure carrying a stable,
vendor-neutral **DataErrorCode**. The repository layer is the only place that
sees the database library's own errors; it translates them into a `DataError` so
nothing above the repository depends on that library. Services also raise `DataError`s of
their own for business-rule failures.
_Defined in_ `src/lib/types/domain/errors.ts`.

**DataErrorCode** — the closed union `DUPLICATE | INVALID_INPUT |
LIMIT_EXCEEDED | NOT_FOUND | UNAVAILABLE | VALIDATION | TIMEOUT | UNKNOWN`. This
is the **stable fact** callers branch on — HTTP status, retry policy, telemetry.

**error copy** — the human-readable message on a failure. Copy is _not_ stable:
it can be overridden per call site. **Never branch on it.** Branch on the code.
See [ADR-0001](docs/adr/0001-service-failures-carry-a-data-error-code.md).

**ServiceResponse&lt;T&gt;** — what a service call returns:
`{ success: true, data: T } | { success: false, error: string, code: DataErrorCode }`.
_Defined in_ `src/lib/services/service.types.d.ts`.

**failure field table** — how a form-backed **Server Action** puts a failed
service write on its form: a `FailureFieldTable` maps a **DataErrorCode** to
the field it marks and the copy shown there, with fallback copy for every
other code, applied by `applyServiceFailure`. On the client,
`useEntitySubmit` marks those fields through `setFormErrors`. See the
2026-11-05 amendments to
[ADR-0001](docs/adr/0001-service-failures-carry-a-data-error-code.md) and
[ADR-0003](docs/adr/0003-entity-forms-share-one-submit-protocol.md).
_Defined in_ `src/lib/actions/form-state-helpers.ts`.

## Layers

**Repository** — the only layer permitted to reach the database library,
enforced by `no-restricted-imports` in `.oxlintrc.json` with a small infra
allowlist. That library is Mongoose
([ADR-0036](docs/adr/0036-mongoose-replaces-prisma.md)). Owns query construction, compare-and-swap claims, and race guards.
Its failures leave as **DataError**s, translated at its edge
([ADR-0037](docs/adr/0037-a-repository-translates-its-failures-at-its-edge.md)).
_In_ `src/lib/repositories/`.

**delete rule** — what happens to the rows that point at a record when that
record is deleted: **cascade** (they are deleted too), **restrict** (the delete
is refused while any exist), or **set null** (they are kept, without the
link). MongoDB has no relations, so nothing happens to them without one.
_Avoid_: foreign key constraint, referential action.
_Defined in_ `packages/data-models/src/delete-rules.ts`.

**read model** — the named shape a **Repository** read returns
(`ArtistNameRecord`, `ArtistSearchMatch`, …). Each is declared once: a
narrower read model is a `Pick` or `Omit` of its base record, never a re-typed
copy. An `AssertExact` drift guard binds it to the `select` that loads it, so a
schema or select change it does not follow fails `pnpm run typecheck`. Callers
name it and never re-spell its fields.
_In_ `src/lib/types/domain/`; drift guards from
`src/lib/repositories/_internal/drift.ts`.

**Service** — business rules and policy over one or more repositories. Returns
`ServiceResponse`. **All business logic lives here**, and callers always go
through a service — never past it to a repository — even when the service
currently only forwards. See
[ADR-0002](docs/adr/0002-business-logic-stays-in-services.md).
_In_ `src/lib/services/`.

**Server Action** — a mutation entry point (`'use server'`). Mutations go here,
never to an API route.
_In_ `src/lib/actions/`.

**API route** — a query entry point (GET). Reads only; mutations belong in
Server Actions.
_In_ `src/app/api/`.

**decorator** — a route wrapper owning a cross-cutting concern: `withAuth`,
`withAdmin`, `withRateLimit`.
_In_ `src/lib/decorators/`.

**action gate** — the one access check a **Server Action** crosses:
`gateAction('signed-in' | 'admin')`, or `runAdminEntityAction`,
which crosses it as `'admin'`. In order, it refuses a request with no session
or no user id (`UNAUTHENTICATED`), a banned account (`BANNED`), and a role the
access asked for does not admit (`FORBIDDEN`): `'admin'` admits an admin
alone. A refusal resolves as
`{ success: false, error, code }`, never a throw, and each action returns it in
its own result type. The route **decorators** apply the same rule
(`refusalFor`) and answer with their HTTP responses. A `'use server'` module
that does not cross it declares itself public on the line after
`'use server'` (`// action-gate: public: <reason>`);
`scripts/check-server-action-gates.spec.ts` fails the gate on any other export.
_In_ `src/lib/auth/action-gate.ts`.

## Domain nouns

**Artist** — a person or act. Carries a generated **bio** (long, short, and alt
variants), **bio images**, and reference links. A bio has no release state of
its own: it is public only while its Artist is a **public artist**, and only
on that Artist's own page — never on an Artist reached through another record
(a release credit, a band member or band, a tour headliner).

**bio image** — one image in an Artist's pool: discovered by a bio generation
job or uploaded by an admin, always re-hosted on our CDN with its license and
attribution. A bio image is either **generated** (owned by the job, replaced on
regeneration) or **custom** (owned by a human, kept through regeneration). An
admin upload is custom from birth; choosing a generated image as a display
image makes it custom. See
[ADR-0008](docs/adr/0008-display-images-are-chosen-by-humans-and-survive-regeneration.md).
_Avoid_: artist image, photo, `Image` (the legacy table nothing public reads).

**display images** — the ordered set of bio images shown for an Artist: all
of them as a collage on the public artist page, the first one on its index
card. There is no cap. Chosen and ordered only by a human; a bio generation
job may **suggest** images but never chooses or displaces a human's choice.
On the admin surface the pool and this set are one client module, the
**artist pool** (`useArtistPool`): every write to either goes through it, a
media manager upload joins the set (last), and a bio editor upload stays in
the pool. Publishing an Artist needs at least one chosen display image
([ADR-0019](docs/adr/0019-publishing-an-artist-needs-a-chosen-display-image.md)).
While no human has chosen, a published Artist's page shows up to three
suggested images that have alt text, or else the first three pool images
that have alt text; the admin marks those tiles **Shown**. An image without
alt text is never shown unless a human chose it. See
[ADR-0008](docs/adr/0008-display-images-are-chosen-by-humans-and-survive-regeneration.md).
_Avoid_: primary images, hero image, featured images (featured is a release
credit).

**genre** — one term describing the music an Artist makes, stored on
`Artist.genres` as a comma-joined list in one normalised form: lowercase and
dash-separated, with `&` and `+` spelled out (`R&B` stores as `r-and-b`).
Human-owned: a bio generation job may **suggest** genres only into a blank
field and never displaces a curated one. Rendered title-cased at read time,
never stored that way. The first three appear on artist cards; the rest show
only on the artist's own page. See
[ADR-0009](docs/adr/0009-genres-are-human-owned-and-survive-regeneration.md).
_Avoid_: style, category, `Genre` (the collection nothing reads — the column
is the source of truth).

**tag** — a free-form term on `Artist.tags`, normalised, owned, and rendered
exactly like a **genre**, but never shown on the public pages. Tags are an
admin's own filing vocabulary. See
[ADR-0009](docs/adr/0009-genres-are-human-owned-and-survive-regeneration.md).
_Avoid_: keyword, label (a Label is a signed-artist entity).

**artist link** — one curated `{ label?, url }` an admin files on an Artist,
shown on that Artist's own page with its label: beside the link in Websites
and Social Media, above it in Contact & Misc. Websites and
social links are `http(s)`; a contact link may also be an email (`mailto:`) or
a phone number (`tel:`), stored normalised. A contact link, and only a
contact link, may also carry a description, a line of plain text saying what
it is for (`{ label?, description?, url }`), shown on the artist's page
between its semibold label and the link. The icon derives from the href at
render; no platform is stored. Human-owned: a bio generation job never writes
one. See [ADR-0020](docs/adr/0020-artist-links-are-one-composite-on-the-artist.md).
_Avoid_: URL (the `Url` model carries a platform enum and is not this),
reference link / bio link (an `ArtistBioLink`, discovered by a job).

**link section** — one of the three parts of `Artist.links`: **Websites** and
**Social Media**, flat lists of **artist links**, and **Contact & Misc**, a
list of admin-defined **link groups** (a heading over its links, e.g.
Booking, Merch). Written whole and kept in the admin's order; an empty
section is not shown. See
[ADR-0020](docs/adr/0020-artist-links-are-one-composite-on-the-artist.md).

**Release** — a published body of work by an Artist, with tracks and
**digital formats** available for download. Its credits have a stored order;
the first is its **album artist**. A public surface names the album artist
only while that Artist is a **public artist** — a hidden album artist leaves
the byline empty, and no later credit takes its place.

**release credit** — how a Release relates to the Artist whose page lists it:
**primary** (the Artist is its album artist), **featured** (credited, but not
first), or **member** (a release by a band the Artist belongs to). Derived
from the stored credit order and band membership when the page is built;
an Artist's page leads with its **latest release**, and every release they
hold a credit on, band releases included, is the releases listing filtered
by that Artist, newest first.
See [ADR-0006](docs/adr/0006-artist-page-lists-every-release-credit.md).
_Avoid_: role (that is the Video term), guest.

**latest release** — the newest listed Release an Artist holds a direct
**release credit** on (primary or featured, never member), by release date:
the one the Artist's page leads with and the artists index card names. A
featured one is shown "by" its album artist when that Artist is public.
Playable (an MP3 track) → its line opens the **listening modal** in place,
its href the **release deep link**; else its title is plain text. See the
2026-10-06 amendment of
[ADR-0006](docs/adr/0006-artist-page-lists-every-release-credit.md).
_Avoid_: newest release (the summary field is named `newestRelease`, but the
page concept is this), featured release (the home page row is a
**spotlight**).

**artist page model** — what a public surface shows of an Artist, built in
one place from the artist's detail read: the name fields, the slug, the
genres, the **artist links** and both bios (sanitized); every **display
image**, each with only what the collage renders and credits; the **latest
release** with its "by"; and whether the Artist holds any listed Release,
band releases included. The artist page reads all of it; the artists index
card reads its first display image and its latest release; a **spotlight**
and the home search read its first display image. It never carries the
pool's internals (original URL, face signal, hashes, display position), and
no release list or band graph.
_Defined in_ `src/lib/services/artist-page-model.ts`.

**listening modal** — the in-place player dialog for a Release
(`ReleasePlayDialog`): its cover, track list, controls, download and share
row. Every opener of a playable Release opens it in place — a cover, the
**latest release** line, a search pick, a collection row, a bio link —
from the click's gesture, and a **release deep link** opens it on arrival,
paused. A Release is never a page of its own. Every opener gets it from one
module, which starts the track inside the click, claims the **playback
session**, and sets the accent and the share row; the opener names the
Release, its layout, footer and where focus returns.
_Defined in_ `src/hooks/use-listening-modal.tsx`.
See [ADR-0023](docs/adr/0023-a-release-is-a-listening-modal-not-a-page.md).
_Avoid_: release page, player page.

**release deep link** — `/releases?artist=<slug>&release=<id>`: a Release's
permalink, the releases listing filtered by an Artist credited on it with the
**listening modal** open on that Release. It is what a share row shares; the
old `/releases/<id>` URL permanently redirects to it.
_Defined in_ `src/lib/utils/release-deep-link.ts`.

**spotlight** — an admin-chosen artist plus one of their Releases shown on the
home page during a date window, ordered by position (then newest first), up
to twelve at a time. Each opens the listening modal on its featured track.
Backed by the `FeaturedArtist` model; with no spotlight to show, the home grid
shows the newest published Releases instead.
_Avoid_: featured artist, featured release, spotlight artist.

**listed artist** — an Artist shown on the public artists index and found by
its search: a **public artist** directly credited (primary or featured) on at
least one published Release, or holding a **video credit** on at least one
**live** Video. A member credit alone does not list an Artist. The playlist
"By artist" search is narrower: it reads Release credits only. See
[ADR-0007](docs/adr/0007-artists-index-lists-only-directly-credited-artists.md)
and
[ADR-0022](docs/adr/0022-an-artist-with-a-live-video-is-listed.md).
_Avoid_: visible artist.

**home search match** — a **public artist** the home page search can find: one
with a direct credit (primary or featured) on a published Release that has a
**playable format** with a file, or a **video credit** on a **live** Video.
Narrower than **listed artist**: an Artist whose only Releases cannot be
played is listed but is not a home search match. A match lists its playable Releases and its
live Videos; a Release that cannot be played is never a row.
_Avoid_: findable artist.

**public artist** — an Artist the public may learn of: published and not
deleted. Nothing that identifies an Artist — name, aka names, slug, image —
appears on a public surface unless the Artist is public. "Published" alone
means only that a publication date is recorded; a published Artist that is
deleted is still hidden. Whether the Artist is still on the label plays no
part. Every **listed artist** is a public artist; a public artist with no
direct credit and no video credit is not listed. See
[ADR-0015](docs/adr/0015-a-release-publishes-its-credited-artists-only-by-confirmation.md)
and
[ADR-0016](docs/adr/0016-an-artist-is-public-whether-or-not-it-is-still-on-the-label.md).
_Avoid_: visible artist, published artist (as a synonym), current artist,
alumni, roster (whether an Artist is still on the label decides nothing).

**visibility rule** — a rule for whether the public may see a record,
declared once as the state each field it reads must be in (set, or unset:
null or absent) and read two ways: as a Mongo `filter` a query spreads in
beside its own clauses, and as a predicate over a row already loaded. There
are two: the
**public artist** rule (`publicArtist`) and the listed Release rule
(`listedRelease`: published and not deleted).
_Defined in_ `src/lib/repositories/_internal/visibility.ts`

**hidden artist** — any Artist that is not a **public artist**. Hiding an
Artist never hides the work that credits it: a Release stays public without
that byline.
_Avoid_: unpublished artist (one of two ways to be hidden), draft artist.

**credit awaiting confirmation** — a **hidden artist** credited on a Release
who would become public by being published: never published and not
deleted. Publishing the Release publishes such an Artist only when an
admin confirmed that Artist, having been shown what goes live with it. See
[ADR-0015](docs/adr/0015-a-release-publishes-its-credited-artists-only-by-confirmation.md).
_Avoid_: pending artist, unconfirmed artist.

**credit decision** — an admin's choice for one **credit awaiting
confirmation**: publish the Artist with the Release, or keep it hidden.
Publishing a Release needs a decision for every such credit; none is made by
omission. An Artist with no chosen **display image** can only be kept hidden
([ADR-0019](docs/adr/0019-publishing-an-artist-needs-a-chosen-display-image.md)).
The admin who decided is recorded on each Artist published.
_Avoid_: confirmation (the whole step, not one artist's choice), approval.

**credit that stays hidden** — a **hidden artist** credited on a Release whom
publishing cannot make public: deleted.
Reported to the admin with the reason; never blocks a publish and is never
changed by one.

**digital format** — one downloadable encoding of a Release (`MP3_320KBPS`,
`AAC`, `FLAC`, …) with its track files. The **free formats** are the
encodings the **free tier** may take; every other format needs
**entitlement**. See
[ADR-0018](docs/adr/0018-download-entitlement-is-decided-by-one-gate.md).

**format upload** — one server-side module that owns a **digital format**'s
upload from the PUT to the confirmed rows: the key shape
(`releases/<id>/digital-formats/<format>/…`), the file checks, the comment
tag, verification, the format rows, and every cleanup — the files of a
batch cancelled before its confirm, the files of a failed confirm, and the
files of the tracks a re-upload replaced. Its files go through an
object-store port, `FormatObjectStore`, with an S3 adapter and a local
in-memory adapter for E2E (`E2E_MODE`), chosen per call by
`formatObjectStore`. A new Release takes its album title from the MP3
metadata; a title another Release holds is refused before any file is
sent, and again at confirm. The picture the MP3 carries is not part of
it: the release form uploads it as the cover once the Release exists, the
way a chosen cover file is uploaded.
_Defined in_ `src/lib/services/format-upload/`.

**withdrawn format** — a **digital format** an admin has soft-deleted. The
**free tier** never gets it; an entitled **download subject** may still
download it until it is hard-deleted, when its files are gone for good.
_Avoid_: deleted format (ambiguous with hard delete).

**playable format** — the one **digital format** a public surface plays:
`MP3_320KBPS`, when it is not withdrawn. Its files are served openly and
need no signature. A public page or payload carries this format and no
other; every other format reaches a listener only through the **download
gate**. A Release whose MP3 is withdrawn has nothing to play.
_Avoid_: stream format, preview format.

**download subject** — who is downloading: a signed-in User, or a **guest**
identified by a visitor cookie together with a browser fingerprint. Every
download rule is keyed on the subject.
_Avoid_: visitor (one half of a guest identity), customer.

**entitlement** — whether a **download subject** holds a non-refunded purchase
of a Release. A refund revokes it. Paying for the Release again restores it:
the refunded purchase takes the new payment, as a user has one per Release.
Entitlement decides which rules apply to a download, never which formats
exist.
_Avoid_: access, has purchased (as a synonym for the unrefunded check).

**local runner** — the Stripe webhook Lambda's handler, served on a
developer's machine: an HTTP adapter and a config that reads the environment,
around the handler production runs. A local payment becomes a purchase by
production's rules, and the app records none itself. It is no part of the
deployed bundle, and no relation of the **job runner**. See
[ADR-0038](docs/adr/0038-the-app-records-no-purchases.md).
_Avoid_: runner (alone, outside its own directory), dev webhook, stand-in.
_Defined in_ `stripe-webhook/src/local-runner/`.

**free tier** — the download rules for a **download subject** without
**entitlement**: the **free formats** only, the **lifetime cap** (a signed-in
user may take five distinct Releases free, ever; a guest has no lifetime cap)
and the **free throttle** (any subject may download one Release three times
per rolling 24 hours). See
[ADR-0018](docs/adr/0018-download-entitlement-is-decided-by-one-gate.md).
_Avoid_: freemium, quota.

**purchase throttle** — the re-download rule for an entitled **download
subject**: five downloads per Release, resetting after six idle hours. More
generous than the **free throttle** by design.
_Avoid_: download limit.

**download gate** — the one decision "may this **download subject** download
these **digital formats** of this Release", and the charge against the
matching cap or throttle, made only once the file to deliver exists. A failed
download is recorded with its reason and charges nothing. See
[ADR-0018](docs/adr/0018-download-entitlement-is-decided-by-one-gate.md).
_Avoid_: download authorization, quota enforcement (two of the four modules it
replaced).

**Video** — an uploaded video asset with **probe** metadata (technical fields
extracted by ffprobe), a **description**, and **enrichment** (externally
sourced facts such as release date; available to any category once the video
names an artist or creator).

**poster candidate** — one frame captured from a Video and stored on it as a
choice for its poster. The first five are captured from the first **sample
window** when the file is picked; every "Next 5 frames" press appends the
next window's five. A Video holds at most 25. The poster is always one of
them, unless an admin uploaded an image by hand.
_Avoid_: thumbnail (the strip's rendering of one), frame (any decoded picture).

**sample window** — the stretch of a Video that one capture samples five
evenly spaced poster candidates from. The first window runs from 3 s to 10 s
(the whole clip when it is that short); each later window is the next stretch
of the same width, and the last one is clipped at the end of the Video.
_Avoid_: segment, range, batch (the frames, not the stretch they came from).

**release date** — the day-precision UTC day a Video was released. It is
**never defaulted**: a **draft** may have none, and today only ever appears
because a human typed it. Publishing requires one. See
[ADR-0004](docs/adr/0004-release-date-is-never-defaulted.md).
_Avoid_: release datetime, upload date.

**draft** — a Video row that has not been published, created the moment its
upload completes so that later work has a row to attach to. A draft may lack a
release date and a description.

**go-live moment** — the instant a published Video becomes visible to the
public, recorded when an admin publishes it. It is distinct from the
**release date**: the release date says when the work came out; the go-live
moment says when this site shows it. A Video with a go-live moment is
**published**, whether that moment has arrived or not.
_Avoid_: publish date (ambiguous with release date).

**scheduled** — a published Video whose go-live moment is still ahead. The
admin listing's published filter includes it; no public surface shows it.
_Avoid_: pending, upcoming, queued.

**live** — a published Video whose go-live moment has arrived. The only
videos a public surface reads; the admin dashboard's published count counts
these alone, so a scheduled Video counts toward the draft side until it goes
live.
_Avoid_: visible, active.

**video credit** — the `VideoArtist` row linking a Video to an Artist, primary
or featured, parsed from the Video's artist string when it is saved. It is the
only link between a Video and an Artist a public surface may use: `Video.artist`
is display copy, never a join key.
_Avoid_: video artist (the display string), artist match.

**release-date lookup** — the bounded automatic search for a Video's release
date from its title and artist, run on upload and on opening a dateless draft.
It retries a fixed number of times per distinct title-and-artist pair and then
stops; a result equal to today's UTC day is a **miss**, not a find.
_Avoid_: autofill, "Find release date".

**pending suggestion** — an enrichment fact that awaits human review before it
changes a Video. A release-date suggestion fills only an **empty** release date
by itself, and never when it names today — today only ever appears because a
human typed it; when a date already exists, or the suggestion is today, it
stays pending until applied or dismissed.
_Avoid_: auto-apply (that is what happens to it, not what it is).

**description** — the prose stored on a Video and shown on its page. It is
only ever entered through the enrichment panel — typed by a human there, or
taken from a **description suggestion**. It is never taken from the file and
never synthesized outside enrichment; a **draft** may lack one. See
[ADR-0005](docs/adr/0005-description-is-edited-only-in-the-enrichment-panel.md).
_Avoid_: blurb (a Release's listing copy), summary.

**description suggestion** — the **pending suggestion** that targets a Video's
description: enrichment's synthesized prose, offered beside the description
with its confidence and sources. Applying it overwrites the description; a
blank description takes it without review, and it is never dismissed. See
[ADR-0005](docs/adr/0005-description-is-edited-only-in-the-enrichment-panel.md).

**post-save work** — what a successful Video save schedules once the row is
written: the **video credit** sync from the artist string, the **probe** of a new
or replaced file, the enrichment dispatch, and the producer sync. A **draft**
also marks its enrichment `pending` before the response, so the edit page's
status poll engages. Everything else runs after the response and never fails
the save. A details-only update re-checks the stored credits first and does
nothing when they already match.
_Defined in_ `src/lib/services/video-post-save-service.ts`.
_Avoid_: kick, after-save hook.

**autosave** — persistence of a single field the moment it changes, without
Save. Today only a persisted Video's release date autosaves, whether a human
picked it or the release-date lookup filled it; Save and Publish still carry
the whole form.

**async job lifecycle** — the shared shape of every background job (bio
generation, images-from-links, video enrichment): `pending → processing →
succeeded/failed`, an atomic token claim, progress checkpoints, and client
polling. Its decisions live in one pure, client-safe module, and its two
gates are deliberately different: **blocksNewTrigger** (a fresh `pending`
blocks a new trigger — a queued job is a job) and the **runner gate**, the
begin write (`mayBeginRunFilter`: only a fresh `processing` stops a run from
beginning — `pending` is the handoff it consumes; collapsing the two
deadlocks). An in-flight job older than the **stale window** (`STALE_JOB_MS`,
above the Lambda's ceiling) is **stale-coerced** to `failed` on read, without
writing; the **client poll deadline** (`CLIENT_POLL_DEADLINE_MS`) exceeds the
stale window so the server's coercion resolves the UI first. Its server half
is the **job runner**. Its client half, **job run** (`useJobRun`), tracks one
run from its trigger to one surfaced outcome: it re-reads the status before
tracking, so a terminal state cached from a previous run is never this run's
result, and resumes a run found in flight after a reload.
_Defined in_ `src/lib/utils/async-job-lifecycle.ts`,
`src/lib/services/job-runner/` and
`src/components/forms/_hooks/use-job-run.ts`.

**job runner** — the server half of the **async job lifecycle**: one module
every background job plugs into through an adapter, which supplies the job's
state reads and writes, its Lambda payload, its fake data and its copy. The
runner owns the rest once: the trigger (not found, refused, in-flight echo,
`pending`), the run (begin, token, signing key, invoke), the stale-coerced
status view, the single-use claim, progress checkpoints and the completion.
The Lambda invoke is a port with a production adapter and one local adapter
shared by every job (`BIO_GENERATOR_FAKE=true`), which POSTs signed
checkpoints and callbacks to the real routes. A job runs on the bio-generator
Lambda unless its adapter names its own, as the re-encode of an
**attachment** does.
_Defined in_ `src/lib/services/job-runner/`.

**signed callback** — a Lambda → app callback or progress POST whose raw body
is HMAC-signed in the `x-job-signature` header with a **job signing key**: a
per-job key the app derives at dispatch from the app-only `JOB_CALLBACK_SECRET`
and the job token, hands to the Lambda inside the invoke payload, and never
stores. The route re-derives the key from the stored token and verifies before
the token compare, so a leaked job token alone can't forge a callback. One
route factory serves every job's callback and progress routes.
See [ADR-0014](docs/adr/0014-lambda-callbacks-are-hmac-signed.md).
_Defined in_ `packages/job-contract/src/signing.ts`,
`src/lib/services/lambda-dispatch.ts` and
`src/lib/decorators/signed-callback-route.ts`.

**bio generation job** — an asynchronous run that produces an Artist's bio via
the `bio-generator` Lambda, following the **async job lifecycle** and reporting
intermediate **progress stages**.

**playback session** — the app-wide guarantee that at most one player is
audible. Any player — a Release, Artist, featured or playlist audio player, or a
Video — **claims** the session when it starts and **releases** it when it goes
away; claiming pauses whoever held it. A media element primed inside a play
gesture claims it at the click, before its player has loaded, and gives up that
claim when the player adopts the element, so the player's own claim never pauses
it. The session knows only `{ id, pause }`, which is what lets it span audio and
video without either side knowing the other exists. Distinct from **player
preferences** (volume and mute), which are shared by every player but are
settings, not playback state.

**Playlist** — a signed-in listener's own ordered list of songs (MP3 tracks
of Releases) and Videos, private or public. Holds at most
`MAX_PLAYLIST_ITEMS` (200) **playlist items**; an add past that is refused
with `LIMIT_EXCEEDED`.

**playlist item** — one song or Video in a Playlist: a snapshot of its title,
artist and duration, plus a reference to its live source. A source that goes
away later (deleted, unpublished, archived) leaves the item listed but
unavailable; adding a source that is already gone is refused with
`NOT_FOUND`.

**duplicate item** — an add whose source is already in the Playlist. Not a
failure but a question: the add answers code `DUPLICATE_ITEM` and adds
nothing, the listener is asked, and confirming adds it again with
`force: true`.

**add to playlist** — the one client module every add of a song or Video to a
saved Playlist goes through (`useAddToPlaylist`): the add, the **duplicate
item** question and its forced retry, and the toasts. It branches only on the
failure's code (`PlaylistActionCode`) and shows the action's **error copy**
as written. A playlist Server Action's failure carries both
(`PlaylistActionResult`), the same split ADR-0001 gives `ServiceResponse`.
_Defined in_ `src/components/playlists/use-add-to-playlist.ts`.

**Tour** — a run of shows an admin files under one title (with subtitles, a
description and notes): its **tour dates** and up to ten **tour images**. The
public sees a Tour only through the dates and headliners it may see; a Tour
whose dates are all hidden reads as not found (ADR-0015).
_Defined in_ `src/lib/services/tours/tour-service.ts`.

**tour date** — one show of a **Tour**: a venue, a start date and show times
with the venue's time zone, ticketing, and an ordered list of headliners
(Artists). Saving a tour date's headliners rewrites their rows, so a
headliner's id can go stale while the admin form is open; a set-time update
or removal that misses by id retries once by tour date + artist.
_Defined in_ `src/lib/services/tours/tour-date-service.ts`.
_Avoid_: show, gig, event.

**tour image** — one image a **Tour** or a **tour date** holds (its owner),
uploaded by an admin through a presigned S3 URL and served from the CDN. A
Tour holds up to ten, a tour date up to twenty; the cap is checked when the
URL is issued and again, atomically per owner, at confirm, so two admins
confirming at once cannot pass it; and a confirm must name an object in
the owner's own key namespace. One module owns both owner kinds — the
cap, the key namespace, the display order, the check that an image belongs
to the owner named, and a delete that removes the object and then the row,
even when the object delete fails. The public sees a Tour's images only on
the Tour it may see; an owner's image list is an admin read, so a hidden
Tour's images are not served either. No public page shows tour date images.
_Defined in_ `src/lib/services/tours/tour-images/`.
_Avoid_: tour photo, `Image` (the release image table), bio image.

**attachment** — one video or audio file a **member** uploaded, carried by a
**message** that starts a thread or by a **topic**'s **description**: at most one each, never an image; see
[ADR-0034](docs/adr/0034-a-board-message-carries-one-re-encoded-video-or-audio-file.md).
_Avoid_: upload, media, asset, file (any stored object).

**picture** — an image a **member** put inside the words of a **message** or
a **reply**: up to four each, with a description, one of three ways the text
runs round it, and at most one of the label's songs, which a slim player
under it plays. See
[ADR-0039](docs/adr/0039-a-board-message-holds-pictures-and-a-super-user-is-not-held.md).
_Avoid_: image (the release image table), photo, **attachment** (video or
audio, beside the words).

**re-encoded copy** — the fresh file written from the decoded picture and
sound of an **attachment**, or from a **picture**, carrying nothing else from the upload. It is the only form
of an attachment a **board moderator** hears or anyone is served; the
uploaded original is never given out, and a message carries an attachment
only once it has one. The size limits a member meets are on the upload
(audio up to 50 MB, a video up to 500 MB and ten minutes); what is kept is
smaller by construction: a video at 720p.
_Avoid_: transcode, sanitized file, scan (nothing is scanned).

**upload agreement** — a member's recorded promise, given before their first
**attachment** or **picture**, to post nothing harmful and only what is theirs to share or shared
with its owner's explicit permission. It is held on the account with its date
and the version of the wording agreed to, and is asked again only when that
wording changes.
_Avoid_: terms (the signup terms and conditions), consent, attestation.

**message board** — `/community`, the page the menu calls Community: the
**topics** in one panel, the open topic's **messages** in the other, and the
field for a new message under both. Anyone may read it. What is open is in
the address, so a topic can be linked. What others write shows on an open
board as it comes in, without a reload. Its search finds a **message** by
its words, by its author's username, or by the **topic** it is in: that
topic's title, a **topic tag**, or its **topic category**. See
[ADR-0032](docs/adr/0032-the-community-is-a-message-board-that-polls.md) and
[ADR-0033](docs/adr/0033-the-board-is-told-when-to-read-again.md).
_Avoid_: forum, chat, community page.

**member** — a signed-in user with a username, who may take part on the
**message board**: start a **topic**, write a **message**, reply and vote.
A reader without an account, or without a username, reads only.
_Avoid_: chat user, participant (one who wrote in a given topic).

**topic** — one titled conversation on the **message board**, started by a
**member**: a title, an optional **description**, one **topic category** and
up to five **topic tags**, over its **messages**. The topic list sorts by Trending (a week's
public messages and votes), Most recent or Oldest.
_Avoid_: channel, thread (a message's replies), post.

**topic tag** — a word a **member** gave a **topic** as they started it, up to
five, in an order that is kept. Pressed, it lists the topics that share it:
those that name it first, then second and so on, the newest first among
equals. Unrelated to an artist's **tag**.
_Avoid_: tag on its own (`Artist.tags`), hashtag, label.

**topic category** — the one of the board's subjects a **topic** is in,
General unless its creator chose another. Pressed, it lists the topics that
share it, the newest first. A topic stored with a category the board does not
have, because another version of it did, is one of General's. A category
taken out of the code's list is **retired**, and its name is not used again
([ADR-0041](docs/adr/0041-a-retired-category-is-read-as-general.md)); one a
moderator archived is still the board's, and can be restored. The code's name
for the one tag or category pressed is `pick`.
_Avoid_: section, board, channel.

**description** (of a topic) — what a **topic** is for, in its creator's
words, shown under its title. It is a **message** of the topic, so it may
hold **pictures** and carry an **attachment**, and may be a **held
message**: the topic is listed meanwhile, without it. It is not among the
topic's messages: it is not counted, searched, voted on or replied to. A
topic started before it could hold those has plain text instead.
_Avoid_: first message, opening post, summary.

**message** — what a **member** writes in a **topic**: text with bold,
italic, links, mentions and **pictures**, with a thumbs up or down from each member at
most. A message written under another is a **reply**.
_Avoid_: post, comment, chat message.

**reply** — a **message** that answers another, shown in that message's
thread. Threads are one level deep: a reply is answered by another reply in
the same thread, which holds at most 100.
_Avoid_: comment, sub-thread.

**thread** — a **message** that starts one, which is any message that is not
a **reply**, together with the replies under it. One nobody has answered is a
thread too.
_Avoid_: **topic** (it holds many threads), conversation, post.

**held message** — a **message** that carries a link, or an **attachment** or
a **picture** from a member who is not a **super user**, from the moment it is written until a **board moderator** approves or removes it. Its
author and the moderators see it, labelled "Awaiting approval"; to everyone
else it does not exist, and it counts nowhere. A moderator's own message is
never held. One a moderator removes loses its attachment and pictures.
_Avoid_: pending (an async job state), awaiting approval as a noun,
flagged.

**archive** — what **board moderators** deleted from the **message board**
and can put back: a **topic** with its **messages**, a message with its
replies, one reply, a **topic tag** or a **topic category**. Nobody else sees
what is in it, except that the author of a message that was itself deleted
still sees that message, labelled "Removed by a moderator". An archived tag is on no topic, and the
topics of an archived category are shown under General. A moderator can
delete something for good instead, and then it is in no archive. See
[ADR-0040](docs/adr/0040-what-a-moderator-deletes-goes-to-an-archive.md).
_Avoid_: trash, bin, soft-deleted (the checkbox a moderator is shown says
"Soft delete"), hidden (a **removed member**'s messages).

**board moderator** — a **member** an admin has trusted to approve **held
messages**, to remove members from the **message board** and let them back,
and to delete from it. The role is the board's own: it reaches nothing else
on the site, and admins moderate without it. On the board an admin does
nothing a moderator cannot; only an admin says who is one. See
[ADR-0043](docs/adr/0043-a-board-moderator-does-what-an-admin-does-on-the-board.md).
_Avoid_: approver, manager (roles the site no longer has), mod.

**can attach** — said of a **member** who may post a video or an audio
**attachment** with a **message**. A **board moderator** and an admin always
can. Any other member can once a moderator has let them, by name, and until
a moderator takes that back. What they attach makes a **held message**,
unless they are a **super user**. A **picture** needs no such leave.
_Avoid_: uploader, contributor, verified (nothing was checked).

**super user** — a **member** who **can attach** and whose **attachments** and
**pictures** are not held: a message of theirs with one is public at once. A
**board moderator** makes them one while approving a message of theirs that
carries a file, or from the list of who can attach. It ends
when their leave to attach is taken back. A link in their message still
holds it. The code's name for it is `exempt`.
_Avoid_: exempt from approval (its name before pictures), trusted, power
user, admin.

**draft attachment** — the one file a **member** has uploaded and not yet
posted. It is re-encoded while it waits, and goes with what they post first
once it is ready: a **message** that starts a thread, or the **description**
of a **topic**. One posted sooner goes without it. A member can remove it at any time, while it is still being
re-encoded too. It is gone if they remove it or can no longer attach. A
member holds one at a time.
_Avoid_: pending upload, draft on its own (a Video row not yet published is
a **draft**).

**composer** — where a **member** writes a **message** or a reply: the
words with their **pictures**, and the **draft attachment** going with them.
On a desktop, the one under the board lifts over the messages while it is
written in, clear of the last one's votes, and can be dragged. What is typed for a
**topic** stays with that topic while the page is open. A file on its way
belongs to the member, not to a topic, and shows wherever they are writing.
_Avoid_: editor (the text field alone), input box, compose bar.

**language filter** — what refuses hateful and sexual language: slurs,
phrases that call a group less than human, words that shame a body, sex
organs and explicit sex. It
reads whatever a **member** writes on the **message board**, moderators and
admins included, and the username, name and address on a profile. A group's
own name is never refused, nor is swearing that is not turned on someone's
body, nor the name of a band it knows, or of an **Artist** or **Release**
here. A **message** it refuses is not stored, and
its writer is warned and keeps their words; it is not a **held message**.
What was stored before it is left as it is. A word it refuses is a
**blocked word**.
_Avoid_: hate speech filter (half of what it does), profanity filter
(swearing is allowed), moderation (a **board moderator**'s), censor.

**removed member** — a **member** a **board moderator** took off the
**message board**. They can still read; they cannot take part, and what they
wrote is hidden from everyone else, its **attachments** with it: a
**message** others replied to stays as a placeholder with no author and no
words. A moderator can let them back, and everything returns.
_Avoid_: banned (a suspended account, site-wide), kicked, blocked.

**standing** — what a **member** may do on the **message board** right now:
whether they are a **removed member**, a **board moderator**, **can
attach**, or are a **super user**. It is read at the moment they
act. A change to it ends what it no longer allows: a **draft attachment** is
discarded, a removed member's **messages** are hidden.
_Avoid_: status (a **message**'s, or a file's), role (the moderator's
alone), permissions, access level.

**abuse report** — a complaint a **member** files against another member, by
username, from the **message board**. It writes to every admin and changes
nothing by itself. Admins see who was reported and never who reported them.
_Avoid_: flag, takedown.

**reported member** — a **member** with at least one **abuse report**
against them. An admin may make them a **removed member**, or leave them be.
_Avoid_: flagged user, chat user.

**announcement** — a text message an admin sends to every opted-in
subscriber, which the **message board** also lists, read-only and without
the opt-out line. It is unread for a **member** until they next open the
board's announcements.
_Avoid_: SMS blast (the stored row's name in code), notification (the
banner's text strip), news.

## Shipping vocabulary

**version** — one shipped build of the software, named by its `vX.Y.Z` tag.
Its tag sits on the release commit, which can be newer than the commit it was
built from. Not a **Release**, which is a body of work by an Artist.
_Avoid_: release (for software), build, deploy (as a noun for the thing shipped).

**deployed commit** — the commit a **version** was built from and health-checked
on. Recorded on the version's release commit. The tag can sit on a newer
commit, so the two are not the same thing.
See [ADR-0012](docs/adr/0012-deploy-pushes-the-prisma-schema-when-it-changes.md).

**live version** — the **version** serving production right now. After a
**rollback** it is older than the newest version. Not the Video **live** state
above.
_Avoid_: current version, deployed version.

**rollback** — a deploy of a **version** older than the **live version**, code
only: it changes no data and no schema, and writes no release commit.
"Previous" means the version just below the live one, so repeated rollbacks
step back one version each time.
See [ADR-0021](docs/adr/0021-a-rollback-is-code-only-and-targets-a-version-tag.md).
_Avoid_: revert (that is a git operation on main), redeploy.

**schema tripwire** — the check a **rollback** makes before rolling: whether the
**live version** removed or retyped a field, or dropped an index, that the
target still declares. Older code may need those, and a rollback never puts
them back, so the run stops unless the operator forces it. Additions pass.

**runtime config manifest** — the one list of every environment variable the
app reads, each with its phase (`runtime`, `build`, `local`) and whether
production can run without it. The boot check, the getters and the drift spec
are all derived from it.
See [ADR-0024](docs/adr/0024-runtime-config-has-one-manifest.md).
_Defined in_ `src/lib/config/env-manifest.ts`.
_Avoid_: env schema, required list.

**feature group** — optional configuration values that only work together,
such as an OAuth client id and secret. With none set the feature is off by
choice; with some set but not enough it is **half-set**: off by mistake,
logged as one error at boot, the server still running.
See [ADR-0024](docs/adr/0024-runtime-config-has-one-manifest.md).

**provider intent** — the social providers the operator means to offer, stated
in the `ENABLED_SOCIAL_PROVIDERS` repository variable. A deploy fails before it
touches the host when an intended provider has no credentials. Distinct from
the providers the server registers (`enabledSocialProviders()`), which follow
the credentials that are actually present.
See [ADR-0024](docs/adr/0024-runtime-config-has-one-manifest.md).
