/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Long } from 'mongodb';
import { Mongoose } from 'mongoose';

import { optional, required } from './fields';
import { Int64, Mixed, defineModel } from './kit';

// What a document holds before it is written, checked without a database.
const { schema } = defineModel('KitProbe', 'kitProbes', {
  count: required(Int64),
  label: required(String),
  limit: optional(Int64),
  facts: optional(Mixed),
});
const KitProbe = new Mongoose().model('KitProbe', schema);

describe('a 64-bit integer field', () => {
  it('holds a whole number as a bigint, which the driver stores in 64 bits', () => {
    const document = new KitProbe({ count: 7, label: 'x' });

    expect(document.toObject().count).toBe(BigInt(7));
  });

  it('takes a Long, as the driver may read one', () => {
    const document = new KitProbe({ count: Long.fromNumber(9), label: 'x' });

    expect(document.toObject().count).toBe(BigInt(9));
  });

  it('refuses a fraction', () => {
    const error = new KitProbe({ count: 1.5, label: 'x' }).validateSync();

    expect(Object.keys(error?.errors ?? {})).toEqual(['count']);
  });

  it('keeps null for an optional field, as Prisma stores it', () => {
    const document = new KitProbe({ count: 1, label: 'x', limit: null });

    expect(document.toObject().limit).toBeNull();
  });

  it('counts 0 as given when the field is required', () => {
    expect(new KitProbe({ count: 0, label: 'x' }).validateSync()).toBeUndefined();
  });

  it('counts an absent value as missing when the field is required', () => {
    const error = new KitProbe({ label: 'x' }).validateSync();

    expect(Object.keys(error?.errors ?? {})).toEqual(['count']);
  });
});

describe('a required string field', () => {
  it('may be empty, as Prisma allows', () => {
    expect(new KitProbe({ count: 1, label: '' }).validateSync()).toBeUndefined();
  });
});

describe('a JSON field', () => {
  // Mongoose's own `minimize` would drop each empty object, and a field that holds only one.
  it.each([[{}], [[{ url: 'x', extra: {} }]], [{ tags: {}, streams: [] }]])(
    'keeps the empty objects of %j, as Prisma stores them',
    (facts) => {
      const document = new KitProbe({ count: 1, label: 'x', facts });

      expect(document.toObject().facts).toEqual(facts);
    }
  );
});

describe('a chosen id', () => {
  // Mongoose's own `id` getter would let a write that names it through, with a new `_id`.
  it('is refused by the name `id`, not dropped', () => {
    const chosen = '0123456789abcdef01234567';

    expect(() => new KitProbe({ count: 1, label: 'x', id: chosen })).toThrow(
      /"id".*not in schema|`id`/
    );
  });
});
