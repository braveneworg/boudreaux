/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { countRows } from '@/test-utils/contract-db/contract-database';
import type { DeleteRule } from '@/test-utils/contract-db/delete-rules';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { applyDeleteRules, type RemovalOptions } from './apply-delete-rules';
import { modelNameOf } from './registry';
import {
  RULE_CASES,
  isStored,
  linkOf,
  openContractConnection,
  outcomeOf,
  seedPair,
} from '../test-utils/contract-support';

import type { ClientSession, Connection } from 'mongoose';

// Contract: told to take the rows that would refuse a removal, the package's
// walker removes them too, with whatever points at them, and applies every
// other rule as it is. It is what the database tools' purge runs, in no
// transaction. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);

let connection: Connection;

const TAKING: RemovalOptions = { session: null, onRestrict: 'take' };

const RESTRICT_CASES = RULE_CASES.filter(({ rule }) => rule.rule === 'restrict');

beforeAll(async () => {
  connection = await openContractConnection();
});

afterAll(async () => {
  await removeSeeded();
  await connection.close();
});

describe('applyDeleteRules, told to take the rows that would refuse', () => {
  it.each(RESTRICT_CASES)('takes the row of $name', async ({ rule }: { rule: DeleteRule }) => {
    const { parentId, otherId, childId, siblingId } = await seedPair(seed, rule);

    const outcome = await outcomeOf(() =>
      applyDeleteRules(connection, rule.parent, { _id: parentId }, TAKING)
    );

    expect({
      outcome,
      parentStored: await isStored(rule.parent, parentId),
      link: await linkOf(rule.child, rule.field, childId),
    }).toEqual({ outcome: 1, parentStored: false, link: 'row gone' });
    await expect(linkOf(rule.child, rule.field, siblingId)).resolves.toBe(otherId);
  });

  it('applies the other rules as they are, and those of the rows it takes', async () => {
    const artistId = await seed('artist');
    const releaseId = await seed('release');
    const creditId = await seed('artistRelease', { artistId, releaseId });
    const formatId = await seed('releaseDigitalFormat', { releaseId });
    const fileId = await seed('releaseDigitalFormatFile', { formatId });
    const imageId = await seed('image', { releaseId });
    const urlId = await seed('url', { releaseId });
    const releaseUrlId = await seed('releaseUrl', { releaseId, urlId });

    await applyDeleteRules(connection, 'release', { _id: releaseId }, TAKING);

    expect({
      release: await isStored('release', releaseId),
      credit: await isStored('artistRelease', creditId),
      format: await isStored('releaseDigitalFormat', formatId),
      file: await isStored('releaseDigitalFormatFile', fileId),
      releaseUrl: await isStored('releaseUrl', releaseUrlId),
      artist: await isStored('artist', artistId),
      image: await linkOf('image', 'releaseId', imageId),
      url: await linkOf('url', 'releaseId', urlId),
    }).toEqual({
      release: false,
      credit: false,
      format: false,
      file: false,
      releaseUrl: false,
      artist: true,
      image: null,
      url: null,
    });
  });

  // In no transaction the record goes first and the rows that point at it go
  // by their link, so one stored after the rules were read goes with them.
  it('takes a row stored after it began', async () => {
    const tourId = await seed('tour');
    const tours = connection.model(modelNameOf('tour'));
    const realDelete = tours.deleteMany.bind(tours);
    let lateImage = '';
    const placed = vi.spyOn(tours, 'deleteMany').mockImplementationOnce((filter) => {
      const sent = realDelete(filter);
      // The image is stored once the rules are read, as the first write is sent.
      const storing = seed('tourImage', { tourId }).then((id) => {
        lateImage = id;
      });
      const delayed = {
        session: (session: ClientSession | null) => storing.then(() => sent.session(session)),
      };
      // Safe: the walker asks the query for its session and awaits that, no more.
      return delayed as unknown as ReturnType<typeof tours.deleteMany>;
    });

    try {
      await applyDeleteRules(connection, 'tour', { _id: tourId }, TAKING);
    } finally {
      placed.mockRestore();
    }

    expect({
      storedLate: lateImage !== '',
      tourStored: await isStored('tour', tourId),
      imagesLeft: await countRows('tourImage', { tourId }),
    }).toEqual({ storedLate: true, tourStored: false, imagesLeft: 0 });
  });
});
