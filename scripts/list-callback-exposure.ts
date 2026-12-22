#!/usr/bin/env node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Read-only inventory for #787: the artists whose bio-generation or
 * images-from-links callback completed while the per-job tokens were publicly
 * readable (from v4.183.0 / v4.352.0 until #785 deployed), so an admin can
 * review or regenerate each one. Reads only — never writes.
 *
 * Usage: `pnpm exec tsx scripts/list-callback-exposure.ts --from <ISO> --to <ISO>`
 * Cross-check each row against CloudWatch (`/aws/lambda/fakefour-bio-generator`)
 * for a matching invocation; a callback with no invocation is a forgery signal.
 */

import dotenv from 'dotenv';

import { openDatabase, type ToolDatabase } from './database/open-database';

dotenv.config({ path: '.env.local' });
dotenv.config();

/** The window's bounds, parsed from `--from` / `--to`. */
export interface ExposureWindow {
  from: Date;
  to: Date;
}

/** One artist with content a callback wrote inside the window. */
export interface ExposureRow {
  artistId: string;
  slug: string;
  displayName: string | null;
  /** When the bio was last generated, if inside the window. */
  bioGeneratedAt: Date | null;
  /** Number of `linked` (images-from-links) pool rows created inside the window. */
  linkedImagesInWindow: number;
}

/** Parse `--from` and `--to` (ISO-8601) from argv; throws on a missing or invalid value. */
export const parseWindow = (argv: string[]): ExposureWindow => {
  const read = (flag: string): Date => {
    const index = argv.indexOf(flag);
    const raw = index === -1 ? undefined : argv.at(index + 1);
    const date = raw ? new Date(raw) : new Date(NaN);
    if (Number.isNaN(date.getTime())) {
      throw new Error(`${flag} must be an ISO-8601 date, got ${raw ?? '(missing)'}`);
    }
    return date;
  };
  const from = read('--from');
  const to = read('--to');
  if (to <= from) {
    throw new Error('--to must be after --from');
  }
  return { from, to };
};

/** The reads the inventory needs, and no write. */
export type ExposureReader = Pick<ToolDatabase, 'find'>;

/**
 * List every artist whose bio was generated inside the window, or who gained
 * `linked` image rows inside it, sorted by slug. All are reads of the
 * collections the callbacks write to; nothing is modified.
 */
export const listCallbackExposure = async (
  database: ExposureReader,
  { from, to }: ExposureWindow
): Promise<ExposureRow[]> => {
  const inWindow = { $gte: from, $lt: to };
  const [generated, linked] = await Promise.all([
    database.find('artist', { bioGeneratedAt: inWindow }),
    database.find('artistBioImage', { origin: 'linked', createdAt: inWindow }),
  ]);
  const linkedArtistIds = linked.map(({ artistId }) => artistId);
  const linkedArtists = await database.find('artist', { _id: { $in: linkedArtistIds } });

  const generatedIds = new Set(generated.map(({ id }) => id));
  const artists = [...generated, ...linkedArtists.filter(({ id }) => !generatedIds.has(id))];
  return artists
    .map(({ id, slug, displayName, bioGeneratedAt }) => ({
      artistId: id,
      slug,
      displayName,
      bioGeneratedAt: generatedIds.has(id) ? bioGeneratedAt : null,
      linkedImagesInWindow: linkedArtistIds.filter((artistId) => artistId === id).length,
    }))
    .sort((a, b) => a.slug.localeCompare(b.slug));
};

/** A plain-text report, one artist per line, for the review checklist. */
export const formatReport = (rows: ExposureRow[], window: ExposureWindow): string => {
  const header = `Callback exposure ${window.from.toISOString()} → ${window.to.toISOString()}: ${rows.length} artist(s)`;
  const lines = rows.map(
    ({ slug, displayName, bioGeneratedAt, linkedImagesInWindow }) =>
      `- ${slug} (${displayName ?? 'no display name'}): bio ${bioGeneratedAt?.toISOString() ?? '—'}, linked images ${linkedImagesInWindow}`
  );
  return [header, ...lines].join('\n');
};

const main = async (): Promise<void> => {
  const window = parseWindow(process.argv.slice(2));
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const database = openDatabase(url);
  try {
    const rows = await listCallbackExposure(database, window);
    console.info(formatReport(rows, window));
  } finally {
    await database.close();
  }
};

if (process.argv[1]?.endsWith('list-callback-exposure.ts')) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
