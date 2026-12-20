/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { deleteRows, findRowIds, insertRow } from '@/test-utils/contract-db/contract-database';
import { rowsMatching, type FragmentWhere } from '@/test-utils/contract-db/data-library';
import type { RowMatch } from '@/test-utils/contract-db/documents';

import {
  artistPublishedFilter,
  artistWhere,
  creditAwaitingConfirmationWhere,
  creditThatStaysHiddenWhere,
} from './artist-where';
import { listedRelease } from './visibility';

// Contract: the artist state fragments, the admin published filter and the
// ADR-0015 credit gates match exactly the rows the rule says on a real
// MongoDB. This is the probe table from
// `docs/lessons/prisma-mongo/gate-where-shapes-need-a-live-probe.md`,
// committed: every artist is credited on one listed release, and `publishedOn`
// / `deletedOn` take each of their three storages. Runs only under
// `pnpm run test:db`.

type Storage = 'absent' | 'null' | 'set';

const STORAGES: Storage[] = ['absent', 'null', 'set'];
const SET_AT = new Date('2026-01-01T00:00:00.000Z');

const dateFor = (storage: Storage): Date | null | undefined =>
  storage === 'set' ? SET_AT : storage === 'null' ? null : undefined;

interface SeededArtist {
  key: string;
  publishedOn: Storage;
  deletedOn: Storage;
}

const prefix = `__contract:${randomUUID()}:`;
const scope = { slug: { startsWith: prefix } } satisfies RowMatch<'artist'>;

const artists: SeededArtist[] = STORAGES.flatMap((publishedOn) =>
  STORAGES.map((deletedOn) => ({
    key: `publishedOn=${publishedOn} deletedOn=${deletedOn}`,
    publishedOn,
    deletedOn,
  }))
);

let listedReleaseId = '';
let draftReleaseId = '';

const expectKeys = (predicate: (artist: SeededArtist) => boolean): string[] =>
  artists
    .filter(predicate)
    .map(({ key }) => key)
    .sort();

const findKeys = async (where: FragmentWhere<'artist'>): Promise<string[]> => {
  const rows = await rowsMatching.artist(scope, where);
  return rows.map(({ slug }) => slug.slice(prefix.length)).sort();
};

beforeAll(async () => {
  listedReleaseId = await insertRow('release', {
    title: `${prefix}listed`,
    releasedOn: SET_AT,
    coverArt: 'https://cdn.example.com/contract.webp',
    publishedAt: SET_AT,
  });
  draftReleaseId = await insertRow('release', {
    title: `${prefix}draft`,
    releasedOn: SET_AT,
    coverArt: 'https://cdn.example.com/contract.webp',
  });

  // A field given as `undefined` is absent from the document.
  for (const artist of artists) {
    const artistId = await insertRow('artist', {
      firstName: 'Contract',
      surname: artist.key,
      slug: `${prefix}${artist.key}`,
      publishedOn: dateFor(artist.publishedOn),
      deletedOn: dateFor(artist.deletedOn),
    });
    await insertRow('artistRelease', { artistId, releaseId: listedReleaseId });
  }
  // One extra artist credited on the draft only: never awaiting confirmation.
  const draftOnlyId = await insertRow('artist', {
    firstName: 'Contract',
    surname: 'draft-only',
    slug: `${prefix}draft-only`,
  });
  await insertRow('artistRelease', { artistId: draftOnlyId, releaseId: draftReleaseId });
});

afterAll(async () => {
  const ids = await findRowIds('artist', scope);
  await deleteRows('artistRelease', { artistId: ids });
  await deleteRows('artist', scope);
  await deleteRows('release', { title: { startsWith: prefix } });
});

describe('artistWhere (Docker Mongo contract)', () => {
  it('notDeleted matches absent and null deletedOn, never a set one', async () => {
    expect(await findKeys(artistWhere.notDeleted)).toEqual(
      expectKeys(({ deletedOn }) => deletedOn !== 'set')
        .concat('draft-only')
        .sort()
    );
  });

  it('deleted matches only a set deletedOn', async () => {
    expect(await findKeys(artistWhere.deleted)).toEqual(
      expectKeys(({ deletedOn }) => deletedOn === 'set')
    );
  });

  it('unpublished matches absent and null publishedOn, never a set one', async () => {
    expect(await findKeys(artistWhere.unpublished)).toEqual(
      expectKeys(({ publishedOn }) => publishedOn !== 'set')
        .concat('draft-only')
        .sort()
    );
  });

  describe('artistPublishedFilter', () => {
    it('true matches every published artist, deleted or not', async () => {
      expect(await findKeys(artistPublishedFilter(true))).toEqual(
        expectKeys(({ publishedOn }) => publishedOn === 'set')
      );
    });

    it('false matches every never-published artist', async () => {
      expect(await findKeys(artistPublishedFilter(false))).toEqual(
        expectKeys(({ publishedOn }) => publishedOn !== 'set')
          .concat('draft-only')
          .sort()
      );
    });

    it('undefined matches everything', async () => {
      expect(await findKeys(artistPublishedFilter(undefined))).toEqual(
        expectKeys(() => true)
          .concat('draft-only')
          .sort()
      );
    });
  });
});

describe('ADR-0015 credit gates (Docker Mongo contract)', () => {
  it('awaiting confirmation on one release: never published, not deleted, credited there', async () => {
    expect(await findKeys(creditAwaitingConfirmationWhere({ releaseId: listedReleaseId }))).toEqual(
      expectKeys(({ publishedOn, deletedOn }) => publishedOn !== 'set' && deletedOn !== 'set')
    );
  });

  it('awaiting confirmation on any listed release ignores a draft-only credit', async () => {
    expect(
      await findKeys(creditAwaitingConfirmationWhere({ release: listedRelease.where }))
    ).toEqual(
      expectKeys(({ publishedOn, deletedOn }) => publishedOn !== 'set' && deletedOn !== 'set')
    );
  });

  it('stays hidden: deleted, whatever publishedOn says', async () => {
    expect(await findKeys(creditThatStaysHiddenWhere({ releaseId: listedReleaseId }))).toEqual(
      expectKeys(({ deletedOn }) => deletedOn === 'set')
    );
  });
});
