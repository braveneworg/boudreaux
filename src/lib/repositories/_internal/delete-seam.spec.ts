/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { DELETE_RULES } from '@fakefour/data-models';

import { lineOf, repositorySources } from '@/test-utils/repository-sources';

// MongoDB applies no delete rule, and Mongoose only through hooks this
// project does not use (ADR-0036). `deleteRecords` applies them, so this
// spec is the seam: a repository that deletes a parent model, or a model it
// cannot name, any other way fails here. A model that is no rule's parent
// may be deleted directly, written as `dataModel('<key>')`. Repositories
// still on Prisma, whose deletes Prisma applies the rules to, are skipped
// until they import the connection, Mongoose, the driver or the package.

/** The one module allowed to delete a parent: it applies the rules. */
const DELETE_FUNCTION = '/_internal/delete-records.ts';

/** An import of the connection, Mongoose, the driver or the schemas package. */
const MONGO_IMPORT = /from '(?:@\/lib\/mongoose|mongoose|mongodb|@fakefour\/data-models)'/;

/** Whether a source reaches MongoDB other than through Prisma, so may delete there. */
const reachesMongo = (source: string): boolean => MONGO_IMPORT.test(source);

const PARENTS = new Set<string>(DELETE_RULES.map(({ parent }) => parent));

/** A Mongoose delete: a method call, or a delete operation of `bulkWrite`. */
const DELETE =
  /\.(?:deleteOne|deleteMany|findOneAndDelete|findByIdAndDelete)\(|\b(?:deleteOne|deleteMany):/g;

/** The model a call is made on, when the text before it ends in `dataModel('<key>')`. */
const CALLED_ON = /dataModel\('(\w+)'\)$/;

const modelBefore = (source: string, index: number): string | undefined =>
  CALLED_ON.exec(source.slice(0, index).trimEnd())?.[1];

/** Each delete in a source that may skip a delete rule, as `line: text`. */
const deletesSkippingRules = (source: string): string[] =>
  [...source.matchAll(DELETE)]
    .filter(({ index }) => {
      const model = modelBefore(source, index);
      return model === undefined || PARENTS.has(model);
    })
    .map((match) => `${lineOf(source, match.index)}: ${match[0]}`);

describe('the delete seam', () => {
  it('flags a delete of a parent, of a model it cannot name, and a bulk delete', () => {
    expect(
      deletesSkippingRules(
        [
          "a: dataModel('session').deleteMany({ userId })",
          "b: dataModel('artist').deleteOne({ _id: id })",
          'c: artists.findByIdAndDelete(id)',
          "d: dataModel('playlistItem')\n    .findOneAndDelete({ _id: id })",
          'e: playlists.bulkWrite([{ deleteOne: { filter } }])',
          "f: deleteRecords('artist', { _id: id })",
          "g: dataModel('user').findByIdAndDelete(id)",
        ].join('\n')
      )
    ).toEqual([
      '2: .deleteOne(',
      '3: .findByIdAndDelete(',
      '6: deleteOne:',
      '8: .findByIdAndDelete(',
    ]);
  });

  it.each([
    "import { dataModel } from '@/lib/mongoose';",
    "import mongoose from 'mongoose';",
    "import type { Model } from 'mongoose';",
    "import { MongoClient } from 'mongodb';",
    "import { MODEL_DEFINITIONS } from '@fakefour/data-models';",
  ])('scans a repository that reaches MongoDB through %s', (line) => {
    expect(reachesMongo(line)).toBe(true);
  });

  it('leaves a repository on Prisma to Prisma', () => {
    expect(reachesMongo("import { prisma } from '@/lib/prisma';")).toBe(false);
  });

  it('scans the delete function’s neighbours, so the scan is looking at the right tree', () => {
    const paths = repositorySources().map(({ path }) => path);

    expect(paths).toContain(DELETE_FUNCTION);
    expect(paths).toContain('/playlist-repository.ts');
  });

  it('leaves no repository on Mongoose deleting a parent but through deleteRecords', () => {
    const offenders = repositorySources()
      .filter(({ path, source }) => path !== DELETE_FUNCTION && reachesMongo(source))
      .flatMap(({ path, source }) => deletesSkippingRules(source).map((hit) => `${path}:${hit}`));

    expect(offenders).toEqual([]);
  });
});
