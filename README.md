# Boudreaux

[![CI](https://github.com/braveneworg/boudreaux/actions/workflows/ci.yml/badge.svg)](https://github.com/braveneworg/boudreaux/actions/workflows/ci.yml)
[![Deploy](https://github.com/braveneworg/boudreaux/actions/workflows/deploy.yml/badge.svg)](https://github.com/braveneworg/boudreaux/actions/workflows/deploy.yml)
[![Coverage](https://img.shields.io/endpoint?url=https://gist.githubusercontent.com/mkelley33/dfb9819d47ec197bb8df7c3165cf472d/raw/coverage-badge.json)](https://github.com/braveneworg/boudreaux/actions/workflows/ci.yml)
[![License: MPL 2.0](https://img.shields.io/badge/License-MPL_2.0-brightgreen.svg)](https://opensource.org/licenses/MPL-2.0)
[![Version](https://img.shields.io/endpoint?url=https://gist.githubusercontent.com/mkelley33/60abe6ab220986485503670eafd1ec2e/raw/version-badge.json)](CHANGELOG.md)
[![Node Version](https://img.shields.io/badge/node-24.x-brightgreen.svg)](package.json)
[![Next.js](https://img.shields.io/badge/Next.js-16.1.6-black)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![TailwindCSS](https://img.shields.io/badge/TailwindCSS-Styling-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Mongoose](https://img.shields.io/badge/Mongoose-ODM-880000?logo=mongoose&logoColor=white)](https://mongoosejs.com)
[![MongoDB](https://img.shields.io/badge/MongoDB-Database-47A248?logo=mongodb&logoColor=white)](https://www.mongodb.com)
[![Docker](https://img.shields.io/badge/Docker-Container-2496ED?logo=docker&logoColor=white)](https://www.docker.com)
[![AWS](https://img.shields.io/badge/AWS-EC2%20%2B%20S3-FF9900?logo=amazonaws&logoColor=white)](https://aws.amazon.com)
[![Vitest](https://img.shields.io/badge/Vitest-Testing-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev)
[![Playwright](https://img.shields.io/badge/Playwright-E2E-2EAD33?logo=playwright&logoColor=white)](https://playwright.dev)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/braveneworg/boudreaux/pulls)
[![Contributors](https://img.shields.io/github/contributors/braveneworg/boudreaux)](https://github.com/braveneworg/boudreaux/graphs/contributors)
[![GitHub Stars](https://img.shields.io/github/stars/braveneworg/boudreaux)](https://github.com/braveneworg/boudreaux/stargazers)
[![GitHub Forks](https://img.shields.io/github/forks/braveneworg/boudreaux)](https://github.com/braveneworg/boudreaux/network/members)

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Purpose

To create a record label web app that allows the artists and labels to spread their music, fans to discover new releases, and administrators to build and deploy a Next.js app with TypeScript, Docker, GitHub Container Registry, GitHub Actions, AWS EC2, and AWS S3 behind Cloudfront CDN.

## Set github secrets

See `.env.example` for required variables.

## Getting Started

First, run the development server:

```bash
pnpm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## pnpm Scripts

### Development

| Script           | Command                | Description                                 |
| ---------------- | ---------------------- | ------------------------------------------- |
| `pnpm run dev`   | `next dev --turbopack` | Start the development server with Turbopack |
| `pnpm run build` | `next build`           | Create a production build                   |
| `pnpm run start` | `next start`           | Start the production server                 |

### Linting & Formatting

| Script                  | Command                                               | Description                              |
| ----------------------- | ----------------------------------------------------- | ---------------------------------------- |
| `pnpm run lint`         | `oxlint --max-warnings 0 --fix`                       | Run oxlint and auto-fix issues           |
| `pnpm run format`       | `prettier --write "**/*.{ts,tsx,js,jsx,json,css,md}"` | Format all files with Prettier           |
| `pnpm run format:check` | `prettier --check "**/*.{ts,tsx,js,jsx,json,css,md}"` | Check formatting without writing changes |

### Testing

| Script                         | Command                                                                       | Description                            |
| ------------------------------ | ----------------------------------------------------------------------------- | -------------------------------------- |
| `pnpm test`                    | `vitest`                                                                      | Run tests in watch mode (default)      |
| `pnpm run test:run`            | `vitest run`                                                                  | Run all tests once and exit            |
| `pnpm run test:watch`          | `vitest --watch`                                                              | Run tests in watch mode                |
| `pnpm run test:ui`             | `vitest --ui`                                                                 | Open the Vitest UI in a browser        |
| `pnpm run test:coverage`       | `vitest run --coverage`                                                       | Run tests with coverage report         |
| `pnpm run test:coverage:check` | `vitest run --coverage && pnpm exec tsx scripts/check-coverage-regression.ts` | Run coverage and check for regressions |
| `pnpm run test:no-css`         | Temporarily disables PostCSS, runs tests, then restores it                    | Run tests without CSS processing       |

### Database

| Script                   | Command                                         | Description                                |
| ------------------------ | ----------------------------------------------- | ------------------------------------------ |
| `pnpm run seed`          | `tsx scripts/seed/seed.ts`                      | Seed the database with initial data        |
| `pnpm run mongo:dump`    | `pnpm exec tsx scripts/mongo-backup.ts dump`    | Create a MongoDB backup archive            |
| `pnpm run mongo:restore` | `pnpm exec tsx scripts/mongo-backup.ts restore` | Restore the database from a backup archive |

### S3

| Script                   | Command                                      | Description                        |
| ------------------------ | -------------------------------------------- | ---------------------------------- |
| `pnpm run s3:backup`     | `pnpm exec tsx scripts/s3-backup.ts backup`  | Back up S3 bucket contents locally |
| `pnpm run s3:restore`    | `pnpm exec tsx scripts/s3-backup.ts restore` | Restore local backup to S3 bucket  |
| `pnpm run s3:list`       | `pnpm exec tsx scripts/s3-backup.ts list`    | List objects in the S3 bucket      |
| `pnpm run s3:upload`     | `pnpm exec tsx scripts/s3-backup.ts upload`  | Upload files to the S3 bucket      |
| `pnpm run images:upload` | `pnpm exec tsx scripts/upload-images.ts`     | Upload images to S3 bucket         |

### Docker

| Script                            | Command                                                   | Description                      |
| --------------------------------- | --------------------------------------------------------- | -------------------------------- |
| `pnpm run docker:build:website`   | `docker build -t ghcr.io/braveneworg/boudreaux/website .` | Build the website Docker image   |
| `pnpm run docker:push:website`    | `docker push ghcr.io/braveneworg/boudreaux/website`       | Push the website image to GHCR   |
| `pnpm run docker:build:nginx`     | `docker build -t ghcr.io/braveneworg/boudreaux/nginx .`   | Build the nginx Docker image     |
| `pnpm run docker:push:nginx`      | `docker push ghcr.io/braveneworg/boudreaux/nginx`         | Push the nginx image to GHCR     |
| `pnpm run docker:publish:website` | `docker:build:website && docker:push:website`             | Build and push the website image |
| `pnpm run docker:publish:nginx`   | `docker:build:nginx && docker:push:nginx`                 | Build and push the nginx image   |

### Other

| Script             | Command | Description                                                    |
| ------------------ | ------- | -------------------------------------------------------------- |
| `pnpm run prepare` | `husky` | Install Husky git hooks (runs automatically on `pnpm install`) |

## Database Backups

The project includes automated MongoDB backup and restore scripts.

### Prerequisites

Install MongoDB Database Tools:

```bash
# macOS
brew install mongodb/brew/mongodb-database-tools

# Ubuntu/Debian
sudo apt-get install mongodb-database-tools

# Windows
# Download from https://www.mongodb.com/try/download/database-tools
```

### Creating Backups

```bash
# Create a backup with auto-generated timestamp filename
pnpm run mongo:dump

# Create a backup with custom filename
pnpm run mongo:dump backups/2026-02-07T10-00-00-mongo-backup.archive
```

Backups are automatically:

- Saved to the `/backups` directory with ISO 8601 timestamps (e.g., `2026-02-07T21-49-07-mongo-backup.archive`)
- Compressed with gzip for efficient storage (~90% compression)
- Limited to the 5 most recent backups (older ones are automatically deleted)

### Restoring from Backup

```bash
# Restore from a backup file
pnpm run mongo:restore backups/2026-02-07T10-00-00-mongo-backup.archive
```

**⚠️ Warning:** Restoring will drop existing collections and replace them with the backup data.

The restore goes into the database `DATABASE_URL` names, and an archive keeps
the name of the database it was dumped from. When the two differ, mongorestore
restores nothing, so `mongo:restore` fails with exit 1 when no documents were
restored, as it does when any document fails to restore. To restore under
another name, run mongorestore yourself with a `--uri` that names no database,
and map the names:

```bash
mongorestore --uri='mongodb://localhost:27018/?replicaSet=rs0' \
  --archive='<archive>' --gzip --drop \
  --nsFrom='<source database>.*' --nsTo='<target database>.*'
```

### What's Included

Each backup includes:

- All database collections and documents
- Indexes and constraints
- Database metadata
- Validation rules

For more details, see [scripts/README.md](scripts/README.md).

## Image Uploads

Upload images to the S3 bucket (and CDN) using the `images:upload` script. Files are placed under the `media/` prefix by default.

### Usage

```bash
# Upload a single image
pnpm run images:upload -- ./path/to/image.jpg

# Upload multiple images (comma-separated)
pnpm run images:upload -- ./photo1.jpg,./photo2.png

# Upload all images in a directory (recursive)
pnpm run images:upload -- --dir ./path/to/images/

# Upload with a custom S3 prefix (overrides default media/)
pnpm run images:upload -- ./image.jpg --prefix custom-folder

# Skip CloudFront cache invalidation
pnpm run images:upload -- ./image.jpg --no-invalidate
```

> **Note:** The `--` after `images:upload` is required for pnpm to forward arguments to the script.

### Options

| Flag                  | Description                                     |
| --------------------- | ----------------------------------------------- |
| `--dir, -d <path>`    | Upload all images from a directory recursively  |
| `--prefix, -p <path>` | S3 key prefix (default: `media`)                |
| `--no-invalidate`     | Skip CloudFront cache invalidation after upload |
| `--help, -h`          | Show help message                               |

### Supported Formats

jpg, jpeg, png, gif, webp, svg, ico, bmp, tiff, tif, avif

### Environment Variables

| Variable                     | Required | Description                                       |
| ---------------------------- | -------- | ------------------------------------------------- |
| `S3_BUCKET`                  | Yes      | S3 bucket name                                    |
| `AWS_REGION`                 | No       | AWS region (default: `us-east-1`)                 |
| `CLOUDFRONT_DISTRIBUTION_ID` | No       | CloudFront distribution ID for cache invalidation |

## Version Bumping

Version bumping, changelog generation, and GitHub Releases are fully automated via the deploy pipeline. After a successful deploy to production, the `version-bump` job in `deploy.yml` reads a PR label to determine the bump level.

### PR Labels

Every new PR is automatically labeled `version:minor`. Change the label before merging to control the version bump:

| Label           | Bump    | When to use                        | Example           |
| --------------- | ------- | ---------------------------------- | ----------------- |
| `version:patch` | `0.0.x` | Bug fixes, small changes           | `0.5.1` → `0.5.2` |
| `version:minor` | `0.x.0` | New features, non-breaking changes | `0.5.1` → `0.6.0` |
| `version:major` | `x.0.0` | Breaking changes                   | `0.5.1` → `1.0.0` |

Remove all version labels to skip the version bump entirely.

### What Happens Automatically

1. PR merges into `main`
2. CI builds the app on `main` (tests, lint, typecheck and e2e ran on the PR, where the `main-branch` ruleset requires each of them)
3. Deploy workflow builds Docker images and deploys to EC2
4. **Version bump job** (after successful deploy):
   - Reads the merged PR's label to determine bump type
   - Runs `pnpm version <patch|minor|major>`
   - Generates a CHANGELOG.md entry from the titles of pull requests associated with commits since the last tag
   - Commits with `chore(release): v<version> [skip ci]`
   - Creates a git tag and GitHub Release

### Changelog Format

Changelog entries follow [Keep a Changelog](https://keepachangelog.com/) format. The section header is inferred from the bump type:

- **major** → `### Changed`
- **minor** → `### Added`
- **patch** → `### Fixed`

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

# Ensure you have Docker Desktop running before attempting to run e2e test

[Download Docker Desktop](https://www.docker.com/products/docker-desktop/)

Open the Docker Desktop application and ensure it is running. You should see the Docker icon in your system tray (Windows) or menu bar (macOS). If Docker is not running, start it from the application.

# Notes on caching

The cache for the featured artists is around 10 minutes, which means that if you add a new release to an artist, it may take up to 10 minutes for that release to appear on the homepage. This is because the homepage fetches the featured artists and their releases from the cache, and the cache is only refreshed every 10 minutes.

However, the queries for the artist pages are not cached, so if you navigate to an artist page, you should see the new release immediately. The cache for the homepage is intended to improve performance and reduce load on the database, but it does mean that there may be a delay in seeing new releases on the homepage. If you want to see the new release on the homepage immediately, you can either wait for the cache to refresh or navigate to the artist page directly.

The caching strategy is designed to balance performance with data freshness. The homepage, which is likely to receive more traffic, benefits from caching to reduce load and improve response times. Artist pages, which are accessed less frequently, can afford to fetch fresh data on each request without significantly impacting performance.

The homepage cache is implemented server-side via `withCache(...)` in `FeaturedArtistsService` with a 10-minute TTL. This means the cache lives on the server, not in the browser, and is shared across all users. Artist page queries bypass this cache and always fetch fresh data.

## Image caching in s3

When you upload images to the S3 bucket, they are served with `Cache-Control: public, max-age=31536000, immutable` headers. This instructs both CloudFront and end-user browsers to cache the image for one year and treat it as immutable.

**Important:** Because the `immutable` directive is set, browser caches will continue serving the cached image for up to a year even if you perform a CloudFront invalidation. A CloudFront invalidation only forces CloudFront's edge caches to refetch from S3 — it has no effect on copies already cached in users' browsers. To reliably update an image for all users, always use one of these strategies:

1. **Upload a new image with a different filename** and update the reference in your application. This is the recommended approach.
2. **Use versioned/hashed filenames** so each new version of an image has a unique URL, guaranteeing all caches treat it as a new resource.

Avoid replacing an image at the same URL and relying on CloudFront invalidation alone — browser-cached copies with `immutable` will not be evicted.

The pnpm script `s3:cache-headers` can be used to set or update cache-control headers for existing S3 objects if needed. This would be the case when you are uploading images directly
to S3 without using the `images:upload` script, which sets appropriate cache-control headers automatically. Prefer the images:upload script for uploading images to ensure proper cache-control headers are set for optimal caching behavior.

# Running the development server

## Prerequisites

### FFmpeg

FFmpeg is required at runtime for writing metadata tags to audio files (FLAC, OGG, AAC, ALAC). It is invoked as a system binary via Node.js `spawn()`.

```bash
# macOS
brew install ffmpeg

# Ubuntu/Debian
sudo apt-get install ffmpeg

# Windows
# Download from https://ffmpeg.org/download.html and add to PATH
```

Verify the installation:

```bash
ffmpeg -version
```

> **Note:** The production Docker image installs FFmpeg automatically via `apk add ffmpeg`.

### Stripe CLI

Install stripe-cli:

```bash
# macOS with Homebrew
brew install stripe/stripe-cli/stripe
```

Then, run the development server:

```bash
pnpm run dev
```

The app records no purchases
([ADR-0038](docs/adr/0038-the-app-records-no-purchases.md)): the Stripe
webhook Lambda's handler does, and locally its local runner serves that
same handler. Install the Lambda's packages once:

```bash
pnpm --dir stripe-webhook install --frozen-lockfile
```

Start the local runner in a second terminal. It listens on
`http://127.0.0.1:4242/webhooks/stripe` and needs `STRIPE_SECRET_KEY`,
`STRIPE_WEBHOOK_SECRET` (the signing secret `stripe listen` prints) and
`DATABASE_URL`. It reads them from the environment, then from `.env` and
`.env.local`; a value on the command wins. It stores purchases, so name
the database on the command (the Docker MongoDB of `pnpm run e2e:docker:up`
here). With no `DATABASE_URL` on the command it writes to the database
your `.env` files name:

```bash
DATABASE_URL='mongodb://localhost:27018/<database>?replicaSet=rs0' pnpm run stripe:webhook
```

Then forward Stripe's events to it from a third terminal:

```bash
pnpm run stripe
```

Until the local runner has stored a purchase, the purchase status poll
answers `confirmed: false`. Set `STRIPE_WEBHOOK_PAUSED=true` on its command
to see production's answer while deliveries are paused (503). It sends the
confirmation email through SES where `EMAIL_FROM` is set.

Run `npx ncu` to check for dependency updates. Update dependencies in `package.json` and run `pnpm install` to apply them.

# A note about Playwright tests

To open last HTML report run:

`pnpm run e2e:report`

# Caching Infrastructure Checklist

See [docs/auto-generated/CACHING_INFRASTRUCTURE_CHECKLIST.md](docs/auto-generated/CACHING_INFRASTRUCTURE_CHECKLIST.md)

# Stripe Webhook Lambda Deployment Readiness

See [docs/auto-generated/stripe-webhook-lambda-deployment-readiness.md](docs/auto-generated/stripe-webhook-lambda-deployment-readiness.md)

## Stripe Webhook IP Allowlist

Production Stripe webhooks go to the `fakefour-stripe-webhook` Lambda
(`stripe-webhook/template.yaml`, API Gateway `POST /webhooks/stripe`), not to
the website. The website has no webhook route
([ADR-0038](docs/adr/0038-the-app-records-no-purchases.md)).

The Lambda keeps its own source-IP allowlist, and nothing in GitHub feeds it:

1. On every invocation the webhook Lambda reads the comma-separated CIDRs from
   the SSM parameter `/fakefour/stripe/webhook-ip-ranges` and rejects any
   request whose API Gateway `sourceIp` (the TCP peer, which a client cannot
   spoof) is outside them. An empty list answers 500.
2. `RefreshIpAllowlistFunction`, in the same stack, runs once a day
   (`rate(1 day)`). It fetches `https://stripe.com/files/ips/ips_webhooks.json`,
   sorts the list, and rewrites the parameter only when it changed. A failed
   fetch or an empty list throws and leaves the parameter as it was.
3. `RefreshIpAllowlistErrorAlarm` fires when the refresh errors on two
   consecutive days. It emails the `AlarmEmail` stack parameter, which
   `deploy-stripe-webhook.yml` sets from the `ALERT_EMAIL` secret.

`deploy-stripe-webhook.yml` deploys the stack on pushes to `main` that touch
`stripe-webhook/` or `packages/data-models/`; it does not pass any IP ranges.

### Seeding and checking the parameter

`scripts/setup-ssm-params.sh` seeds the parameter with the rest of the
Lambda's SSM values. After a first deploy, invoke the refresh once instead of
waiting for the schedule, then read the parameter back (both steps are in
[Step 10 of the deployment readiness guide](docs/auto-generated/stripe-webhook-lambda-deployment-readiness.md#step-10-bootstrap-the-stripe-ip-allowlist-refresh-lambda)):

```bash
aws ssm get-parameter --name /fakefour/stripe/webhook-ip-ranges \
  --query 'Parameter.Value' --output text
```

### Local development

The Lambda's local runner (see [Stripe CLI](#stripe-cli)) runs the same
check with an allowlist of this machine's own addresses, `127.0.0.1` and
`::1`: it listens on `127.0.0.1` only, and `stripe listen` forwards from
there. It reads no `STRIPE_WEBHOOK_IP_RANGES`. A `SKIP_STRIPE_IP_CHECK=true`
left in your `.env` files from the old route still skips the check in the
handler, as it does in the Lambda; remove it. The listening address and the
signature check hold either way.
