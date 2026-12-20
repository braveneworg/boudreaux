/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { MODEL_DEFINITIONS } from '@fakefour/data-models';
import { Prisma } from '@prisma/client';

import { describeMongoosePaths, describePrismaFields } from '@/test-utils/schema-parity';

// While both libraries are present, every Mongoose schema must store what the
// Prisma schema stores: the same fields under the same names, each with the
// same type, list, required and default. The Prisma side is read from its own
// metadata, so a field that changes there fails here until the schema follows.

const prismaModels = Prisma.dmmf.datamodel.models;

describe('the Mongoose schemas', () => {
  it('cover every Prisma model, under its own name and collection', () => {
    expect(
      Object.values(MODEL_DEFINITIONS)
        .map(({ name, collection }) => `${name}:${collection}`)
        .sort()
    ).toEqual(prismaModels.map(({ name }) => `${name}:${name}`).sort());
  });

  it.each(prismaModels.map(({ name }) => [name]))('store %s as Prisma does', (name) => {
    const definition = Object.values(MODEL_DEFINITIONS).find((model) => model.name === name);

    expect(describeMongoosePaths(definition?.schema)).toEqual(describePrismaFields(name));
  });
});
