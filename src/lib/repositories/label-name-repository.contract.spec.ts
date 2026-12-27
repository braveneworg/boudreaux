/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { SEXUAL_WORD, SLUR } from '@/test-utils/blocked-words';
import { deleteRows, insertRow } from '@/test-utils/contract-db/contract-database';

import { LabelNameRepository } from './label-name-repository';

// Contract: on a real MongoDB, which of the label's names hold a word. Runs
// only under `pnpm run test:db`.

const prefix = `contract-${randomUUID()}`;
const PAST = new Date('2026-01-01T00:00:00.000Z');

beforeAll(async () => {
  const artist = (slug: string, fields: object) =>
    insertRow('artist', { firstName: 'A', surname: 'B', slug: `${prefix}-${slug}`, ...fields });
  const release = (title: string, fields: object) =>
    insertRow('release', {
      releasedOn: PAST,
      title: `${prefix} ${title}`,
      coverArt: 'https://x.example/a.jpg',
      ...fields,
    });

  await artist('shown', { displayName: `${prefix} ${SLUR} Machine`, publishedOn: PAST });
  await artist('parts', { firstName: prefix, surname: `${SEXUAL_WORD}ens`, publishedOn: PAST });
  await artist('draft', { displayName: `${prefix} ${SLUR} Draft` });
  await release(`${SLUR}s of Trust`, { publishedAt: PAST });
  await release(`${SLUR} Gone`, { publishedAt: PAST, deletedOn: PAST });
});

afterAll(async () => {
  await deleteRows('artist', { slug: { startsWith: prefix } });
  await deleteRows('release', { title: { startsWith: prefix } });
});

const ours = (names: string[]): string[] =>
  names
    .filter((name) => name.includes(prefix))
    .map((name) => name.slice(prefix.length + 1))
    .sort();

describe('LabelNameRepository.findContaining (Docker Mongo contract)', () => {
  it('finds the public artists and listed releases whose name holds the word, in any case', async () => {
    await expect(
      LabelNameRepository.findContaining(SLUR.toUpperCase()).then(ours)
    ).resolves.toEqual([`${SLUR} Machine`, `${SLUR}s of Trust`]);
  });

  it('names an artist without a display name by their own', async () => {
    await expect(LabelNameRepository.findContaining(SEXUAL_WORD).then(ours)).resolves.toEqual([
      `${SEXUAL_WORD}ens`,
    ]);
  });

  it.each(['(', '.*', 'a{2'])('reads %s as text', async (term) => {
    await expect(LabelNameRepository.findContaining(term).then(ours)).resolves.toEqual([]);
  });
});
