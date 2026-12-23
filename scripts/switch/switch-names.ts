/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/*
 * What the switch scripts know about the collections (ADR-0036, the switch
 * plan in docs/auto-generated/2026-12-21-mongoose-switch-plan.md): each kept
 * model's old and new name, the seven retired models, the collections
 * Prisma left behind, and the collections left alone. The retired models
 * are written out, not read from the package, because #984 removes them
 * from it.
 */
import { MODEL_DEFINITIONS } from '@fakefour/data-models';

/** A kept model's collection under Prisma's name and under its own. */
export interface CollectionPair {
  model: string;
  oldName: string;
  newName: string;
  /** The top-level fields its schema names, `_id` and its stamps included. */
  fields: string[];
}

/**
 * A row's field that links to a retired model's collection, and what the
 * drop does to it: an optional link is set to null, as its delete rule did;
 * a required one is left as it is, since nothing reads what it names.
 */
export interface RetiredLink {
  model: string;
  field: string;
  onDrop: 'set null' | 'left as is';
}

/** An unused model whose collection is dropped, with what still links to it (#984). */
export interface RetiredCollection {
  /** The key the package defined it under, which its delete rules name. */
  model: string;
  oldName: string;
  newName: string;
  links: RetiredLink[];
}

export const RETIRED: readonly RetiredCollection[] = [
  { model: 'authenticator', oldName: 'Authenticator', newName: 'authenticators', links: [] },
  { model: 'genre', oldName: 'Genre', newName: 'genres', links: [] },
  {
    model: 'label',
    oldName: 'Label',
    newName: 'labels',
    links: [{ model: 'artistLabel', field: 'labelId', onDrop: 'left as is' }],
  },
  {
    model: 'tag',
    oldName: 'Tag',
    newName: 'tags',
    links: [{ model: 'release', field: 'tagId', onDrop: 'set null' }],
  },
  { model: 'variants', oldName: 'Variants', newName: 'variants', links: [] },
  { model: 'instrument', oldName: 'Instrument', newName: 'instruments', links: [] },
  {
    model: 'guestDownloadCount',
    oldName: 'GuestDownloadCount',
    newName: 'guestDownloadCounts',
    links: [],
  },
];

/**
 * Collections Prisma's models left behind before the switch: no model names
 * them and nothing reads them, so clean-up drops them, their documents kept
 * in the removed file (the owner's decision, 2026-12-22).
 */
export const PRISMA_LEFTOVERS: readonly string[] = [
  'ArtistGroup',
  'Group',
  'Notification',
  'ReleaseTrack',
  'TourHeadliner',
  'TrackArtist',
  'VerificationToken',
];

/** The live chat's (ADR-0032) and the submissions' (ADR-0035) collections: counted, never changed. */
export const COUNTED_ONLY: readonly string[] = [
  'ChatMessage',
  'ChatUser',
  'ChatRateLimitLog',
  'Submission',
  'SubmissionReport',
  'SubmissionViewEvent',
  'SubmissionAttachment',
];

/** Every model the registry defines; the retired ones are no longer in it. */
export const COLLECTION_PAIRS: readonly CollectionPair[] = Object.entries(MODEL_DEFINITIONS).map(
  ([model, { name, collection, schema }]) => ({
    model,
    oldName: name,
    newName: collection,
    fields: [...new Set(Object.keys(schema.paths).map((path) => path.split('.')[0] ?? path))],
  })
);

/** The name a model's rows are read under, or null when it is stored under neither. */
export type StoredName = (model: string) => string | null;

/**
 * The name a model's rows are read under: the new one once it holds them,
 * else the old one while it exists, else an empty new one, else null.
 *
 * @param documents - each existing collection's name and document count
 */
export const storedNameOf = (
  { oldName, newName }: CollectionPair,
  documents: ReadonlyMap<string, number>
): string | null => {
  if ((documents.get(newName) ?? 0) > 0) return newName;
  if (documents.has(oldName)) return oldName;
  return documents.has(newName) ? newName : null;
};

/**
 * The models whose orphaned rows are listed, never removed, and what the
 * report calls them: a purchase is a member's record, and removing a ban
 * would lift it (#984).
 */
export const KEPT_CHILDREN: ReadonlyMap<string, string> = new Map([
  ['releasePurchase', 'purchases'],
  ['bannedIdentity', 'bans'],
]);

/** Each kept model's stored name, read from `documents` (`storedNameOf`); null for any other model. */
export const storedNames = (documents: ReadonlyMap<string, number>): StoredName => {
  const pairs = new Map(COLLECTION_PAIRS.map((pair) => [pair.model, pair]));
  return (model) => {
    const pair = pairs.get(model);
    return pair ? storedNameOf(pair, documents) : null;
  };
};
