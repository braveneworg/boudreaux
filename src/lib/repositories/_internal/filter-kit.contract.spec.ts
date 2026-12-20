/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { closeDataConnection, dataModel } from '@/lib/mongoose';
import { deleteRows, insertRow } from '@/test-utils/contract-db/contract-database';

import {
  allOf,
  containsText,
  equalsText,
  inTexts,
  isPresent,
  isUnset,
  isUnsetOr,
} from './filter-kit';

// Contract: on a real MongoDB, through Mongoose, the filter kit's null
// helpers treat an absent field as null, as the where kit's do for Prisma,
// and its text helpers read their value as the characters themselves,
// whatever the case. Runs only under `pnpm run test:db`.
//
// The rows are producers: a free-text name and one optional field.

const prefix = `__contract:${randomUUID()}:`;
const NAMES = ['a.c', 'abc', 'A.C', '(x', 'plain', 'plain\n'];
const named = (name: string): string => `${prefix}${name}`;

const CREATOR = '0123456789abcdef01234567';
const OTHER_CREATOR = '76543210fedcba9876543210';

const MADE_BY = ['made by one', 'made by another', 'made by null'];

/** Every row this spec stores, by its full name. */
const SEEDED = [...NAMES, ...MADE_BY].map(named);

/** The names, without the prefix, of this spec's rows a filter matches. */
const find = async (filter: Record<string, unknown>): Promise<string[]> => {
  const rows = await dataModel('producer')
    .find(allOf({ name: { $in: SEEDED } }, filter))
    .lean();
  return rows.map(({ name }) => name.slice(prefix.length)).sort();
};

// Every row is seeded here: the tests run shuffled and only read.
beforeAll(async () => {
  for (const name of NAMES) {
    await insertRow('producer', { name: named(name) });
  }
  await insertRow('producer', { name: named('made by one'), createdBy: CREATOR });
  await insertRow('producer', { name: named('made by another'), createdBy: OTHER_CREATOR });
  await insertRow('producer', { name: named('made by null'), createdBy: null });
});

afterAll(async () => {
  await deleteRows('producer', { name: { startsWith: prefix } });
  await closeDataConnection();
});

describe('the filter kit (Docker Mongo contract)', () => {
  describe('isUnset', () => {
    it('matches a field that is null or absent', async () => {
      expect(await find(isUnset('createdBy'))).toEqual([...NAMES, 'made by null'].sort());
    });
  });

  describe('isUnsetOr', () => {
    it('matches the value, null or absent', async () => {
      expect(await find(isUnsetOr('createdBy', CREATOR))).toEqual(
        [...NAMES, 'made by null', 'made by one'].sort()
      );
    });
  });

  describe('isPresent', () => {
    it('matches only a field holding a value', async () => {
      expect(await find(isPresent('createdBy'))).toEqual(['made by another', 'made by one']);
    });
  });

  describe('allOf', () => {
    it('matches what every clause matches', async () => {
      expect(await find(allOf(isPresent('createdBy'), { createdBy: CREATOR }))).toEqual([
        'made by one',
      ]);
    });
  });

  describe('containsText', () => {
    it('reads a dot as a dot, whatever the case', async () => {
      expect(await find({ name: containsText('a.c') })).toEqual(['A.C', 'a.c']);
    });

    it('reads an opening parenthesis as one, without failing', async () => {
      expect(await find({ name: containsText('(x') })).toEqual(['(x']);
    });

    it('does not read `.*` as "anything"', async () => {
      expect(await find({ name: containsText(`${prefix}.*`) })).toEqual([]);
    });
  });

  describe('equalsText', () => {
    it('matches the whole value and nothing a pattern would', async () => {
      expect(await find({ name: equalsText(named('a.c')) })).toEqual(['A.C', 'a.c']);
    });

    it('does not match a value that only begins the same way', async () => {
      expect(await find({ name: equalsText(named('a.')) })).toEqual([]);
    });

    it('does not match the value with a newline after it', async () => {
      expect(await find({ name: equalsText(named('plain')) })).toEqual(['plain']);
    });

    it('reads an opening parenthesis as one, without failing', async () => {
      expect(await find({ name: equalsText(named('(x')) })).toEqual(['(x']);
    });
  });

  describe('inTexts', () => {
    it('matches each whole value, whatever the case', async () => {
      expect(await find({ name: inTexts([named('a.c'), named('PLAIN')]) })).toEqual([
        'A.C',
        'a.c',
        'plain',
      ]);
    });

    it('reads an opening parenthesis as one, without failing', async () => {
      expect(await find({ name: inTexts([named('(x')]) })).toEqual(['(x']);
    });

    it('matches nothing for no values', async () => {
      expect(await find({ name: inTexts([]) })).toEqual([]);
    });
  });
});
