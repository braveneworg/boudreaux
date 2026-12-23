/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { MODEL_DEFINITIONS } from '@fakefour/data-models';

import {
  COLLECTION_PAIRS,
  COUNTED_ONLY,
  PRISMA_LEFTOVERS,
  RETIRED,
  storedNameOf,
} from './switch-names';

const pairOf = (model: string): (typeof COLLECTION_PAIRS)[number] | undefined =>
  COLLECTION_PAIRS.find((pair) => pair.model === model);

describe('COLLECTION_PAIRS', () => {
  it('pairs each kept model’s old name with its new one', () => {
    expect(pairOf('releasePurchase')).toMatchObject({
      oldName: 'ReleasePurchase',
      newName: 'releasePurchases',
    });
  });

  it('knows the fields a model’s schema names, its id and stamps included', () => {
    expect(pairOf('verification')?.fields).toEqual(
      expect.arrayContaining(['_id', 'identifier', 'value', 'expiresAt', 'createdAt'])
    );
  });

  it('names a nested field by its top-level name only', () => {
    expect(pairOf('release')?.fields.filter((field) => field.includes('.'))).toEqual([]);
  });

  it('leaves out the retired models, which are dropped, never renamed', () => {
    const retired = new Set(RETIRED.map(({ oldName }) => oldName));

    expect(COLLECTION_PAIRS.filter(({ oldName }) => retired.has(oldName))).toEqual([]);
  });

  it('pairs every model the registry defines', () => {
    expect(COLLECTION_PAIRS).toHaveLength(Object.keys(MODEL_DEFINITIONS).length);
  });
});

describe('RETIRED', () => {
  it('names the seven unused models by their old and new names', () => {
    expect(RETIRED.map(({ oldName, newName }) => `${oldName}/${newName}`)).toEqual([
      'Authenticator/authenticators',
      'Genre/genres',
      'Label/labels',
      'Tag/tags',
      'Variants/variants',
      'Instrument/instruments',
      'GuestDownloadCount/guestDownloadCounts',
    ]);
  });

  // labelId is required; tagId is optional, and its delete rule set it to null.
  it('knows which rows still link to a label or a tag, and what the drop does to them', () => {
    expect(RETIRED.flatMap(({ links }) => links)).toEqual([
      { model: 'artistLabel', field: 'labelId', onDrop: 'left as is' },
      { model: 'release', field: 'tagId', onDrop: 'set null' },
    ]);
  });
});

describe('PRISMA_LEFTOVERS', () => {
  it('names the seven collections Prisma left behind before the switch', () => {
    expect(PRISMA_LEFTOVERS).toEqual([
      'ArtistGroup',
      'Group',
      'Notification',
      'ReleaseTrack',
      'TourHeadliner',
      'TrackArtist',
      'VerificationToken',
    ]);
  });

  it('shares no name with a collection the switch keeps, retires or leaves alone', () => {
    const known = new Set([
      ...COLLECTION_PAIRS.flatMap(({ oldName, newName }) => [oldName, newName]),
      ...RETIRED.flatMap(({ oldName, newName }) => [oldName, newName]),
      ...COUNTED_ONLY,
    ]);

    expect(PRISMA_LEFTOVERS.filter((name) => known.has(name))).toEqual([]);
  });
});

describe('COUNTED_ONLY', () => {
  it('names the live chat’s and the submissions’ collections, which are left alone', () => {
    expect(COUNTED_ONLY).toEqual([
      'ChatMessage',
      'ChatUser',
      'ChatRateLimitLog',
      'Submission',
      'SubmissionReport',
      'SubmissionViewEvent',
      'SubmissionAttachment',
    ]);
  });
});

describe('storedNameOf', () => {
  const pair = { model: 'user', oldName: 'User', newName: 'users', fields: [] };
  const stored = (entries: Array<[string, number]>): Map<string, number> => new Map(entries);

  it('reads the new name once it holds the documents', () => {
    expect(
      storedNameOf(
        pair,
        stored([
          ['User', 0],
          ['users', 3],
        ])
      )
    ).toBe('users');
  });

  it('reads the old name before the rename', () => {
    expect(storedNameOf(pair, stored([['User', 3]]))).toBe('User');
  });

  // Something wrote under the new name too early, or made it empty.
  it('reads the old name while the new one is there but empty', () => {
    expect(
      storedNameOf(
        pair,
        stored([
          ['User', 3],
          ['users', 0],
        ])
      )
    ).toBe('User');
  });

  it('reads an empty new name when the old one is gone', () => {
    expect(storedNameOf(pair, stored([['users', 0]]))).toBe('users');
  });

  it('answers null when neither name exists', () => {
    expect(storedNameOf(pair, stored([]))).toBeNull();
  });
});
