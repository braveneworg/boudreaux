/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import { closeDataConnection } from '@/lib/mongoose';
import { DataError } from '@/lib/types/domain/errors';
import { countRows, readDocument } from '@/test-utils/contract-db/contract-database';
import {
  DELETE_RULES,
  type DeleteRule,
  type DeleteRuleKind,
} from '@/test-utils/contract-db/delete-rules';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';
import type { ContractModel } from '@/test-utils/contract-db/stored-rows';

import { deleteRecord, deleteRecords } from './delete-records';
import { runTransaction } from './transaction';

// Contract: the one delete function (ADR-0036) applies every delete rule the
// contract expects, in a transaction, as Prisma does today. The rules it is
// held to are the contract's own list, not the table it applies. Runs only
// under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;

const { seed, removeSeeded } = sampleSeeder(prefix);

/** What a row's link reads now: the row it names, null, or that the row is gone. */
const linkOf = async (child: ContractModel, field: string, id: string): Promise<string | null> => {
  const document = await readDocument(child, id);
  const link: unknown = document === null ? 'row gone' : Reflect.get(document, field);
  return link === null ? null : String(link);
};

/** How a delete ended: how many records went, or the code it was refused with. */
const outcomeOf = async (remove: () => Promise<number>): Promise<number | string> => {
  try {
    return await remove();
  } catch (error) {
    return error instanceof DataError ? error.code : String(error);
  }
};

const isStored = async (model: ContractModel, id: string): Promise<boolean> =>
  (await countRows<ContractModel>(model, { id })) === 1;

const EXPECTED = new Map<DeleteRuleKind, (parentId: string) => object>([
  ['cascade', () => ({ outcome: 1, parentStored: false, link: 'row gone' })],
  ['restrict', (parentId) => ({ outcome: 'VALIDATION', parentStored: true, link: parentId })],
  ['set null', () => ({ outcome: 1, parentStored: false, link: null })],
]);

const CASES = DELETE_RULES.map((rule) => ({
  name: `${rule.child}.${rule.field} -> ${rule.parent}: ${rule.rule}`,
  rule,
}));

afterAll(async () => {
  await removeSeeded();
  await closeDataConnection();
});

describe('deleteRecords (Docker Mongo contract)', () => {
  it.each(CASES)('applies $name', async ({ rule }: { rule: DeleteRule }) => {
    const parentId = await seed(rule.parent);
    const otherId = await seed(rule.parent);
    const childId = await seed(rule.child, { [rule.field]: parentId });
    const siblingId = await seed(rule.child, { [rule.field]: otherId });

    const outcome = await outcomeOf(() => deleteRecords(rule.parent, { _id: parentId }));

    expect({
      outcome,
      parentStored: await isStored(rule.parent, parentId),
      link: await linkOf(rule.child, rule.field, childId),
    }).toEqual(EXPECTED.get(rule.rule)?.(parentId));
    // A row of another parent is never touched.
    await expect(linkOf(rule.child, rule.field, siblingId)).resolves.toBe(otherId);
  });

  it('applies the rules of what it cascades to, all the way down', async () => {
    const userId = await seed('user');
    const topicId = await seed('boardTopic', { creatorId: userId });
    const messageId = await seed('boardMessage', { topicId });
    const voteId = await seed('boardVote', { messageId, topicId });

    await deleteRecords('user', { _id: userId });

    await expect(
      Promise.all([
        isStored('boardTopic', topicId),
        isStored('boardMessage', messageId),
        isStored('boardVote', voteId),
      ])
    ).resolves.toEqual([false, false, false]);
  });

  it('deletes every record matched, and answers how many went', async () => {
    const playlistIds = [await seed('playlist'), await seed('playlist')];
    const itemId = await seed('playlistItem', { playlistId: playlistIds[0] });

    const deleted = await deleteRecords('playlist', { _id: { $in: playlistIds } });

    expect({ deleted, itemStored: await isStored('playlistItem', itemId) }).toEqual({
      deleted: 2,
      itemStored: false,
    });
  });

  it('answers 0 when nothing matches', async () => {
    await expect(deleteRecords('playlist', { title: `${prefix}no such playlist` })).resolves.toBe(
      0
    );
  });

  it('undoes every other rule when one refuses the delete', async () => {
    const userId = await seed('user');
    const sessionId = await seed('session', { userId });
    const banId = await seed('bannedIdentity', { bannedByAdminId: userId });

    const outcome = await outcomeOf(() => deleteRecords('user', { _id: userId }));

    expect({
      outcome,
      userStored: await isStored('user', userId),
      sessionStored: await isStored('session', sessionId),
      banLink: await linkOf('bannedIdentity', 'bannedByAdminId', banId),
    }).toEqual({ outcome: 'VALIDATION', userStored: true, sessionStored: true, banLink: userId });
  });

  it('joins a transaction it is given, so the caller’s failure undoes it', async () => {
    const playlistId = await seed('playlist');
    const itemId = await seed('playlistItem', { playlistId });
    const failure = new DataError('LIMIT_EXCEEDED', 'refused after the delete');

    const outcome = runTransaction(async (session) => {
      await deleteRecords('playlist', { _id: playlistId }, session);
      throw failure;
    });

    await expect(outcome).rejects.toBe(failure);
    await expect(
      Promise.all([isStored('playlist', playlistId), isStored('playlistItem', itemId)])
    ).resolves.toEqual([true, true]);
  });
});

describe('deleteRecord (Docker Mongo contract)', () => {
  it('deletes the one record with what cascades from it, answering it as stored', async () => {
    const id = await seed('tour');
    const imageId = await seed('tourImage', { tourId: id });
    const stored = await readDocument('tour', id);

    expect(await deleteRecord('tour', id)).toEqual(stored);
    expect([await isStored('tour', id), await isStored('tourImage', imageId)]).toEqual([
      false,
      false,
    ]);
  });

  it('is NOT_FOUND when no record has the id', async () => {
    await expect(deleteRecord('tour', new ObjectId().toHexString())).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
