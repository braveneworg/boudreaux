/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { DeleteRule, DeleteRuleKind } from '@/test-utils/contract-db/delete-rules';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { applyDeleteRules, type RemovalOptions } from './apply-delete-rules';
import {
  RULE_CASES,
  isStored,
  linkOf,
  openContractConnection,
  outcomeOf,
  seedPair,
} from '../test-utils/contract-support';

import type { Connection } from 'mongoose';

// Contract: the package's one walker applies every delete rule (ADR-0036),
// on a connection and in a session its caller hands it. The rules it is held
// to are the contract's own list, not the table it applies. What it does
// when told to take the rows that would refuse is in
// `apply-delete-rules.taking.contract.spec.ts`. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);

let connection: Connection;

const REFUSING: RemovalOptions = { session: null, onRestrict: 'refuse' };

const refusalOf = (rule: DeleteRule): object => ({
  name: 'DeleteRefusedError',
  message: `Cannot remove ${rule.parent}: ${rule.child}.${rule.field} still points at it`,
  rule: { parent: rule.parent, child: rule.child, field: rule.field, rule: 'restrict' },
});

const EXPECTED = new Map<DeleteRuleKind, (rule: DeleteRule, parentId: string) => object>([
  ['cascade', () => ({ outcome: 1, parentStored: false, link: 'row gone' })],
  [
    'restrict',
    (rule, parentId) => ({ outcome: refusalOf(rule), parentStored: true, link: parentId }),
  ],
  ['set null', () => ({ outcome: 1, parentStored: false, link: null })],
]);

beforeAll(async () => {
  connection = await openContractConnection();
});

afterAll(async () => {
  await removeSeeded();
  await connection.close();
});

describe('applyDeleteRules (Docker Mongo contract)', () => {
  it.each(RULE_CASES)('applies $name', async ({ rule }: { rule: DeleteRule }) => {
    const { parentId, otherId, childId, siblingId } = await seedPair(seed, rule);

    const outcome = await outcomeOf(() =>
      applyDeleteRules(connection, rule.parent, { _id: parentId }, REFUSING)
    );

    expect({
      outcome,
      parentStored: await isStored(rule.parent, parentId),
      link: await linkOf(rule.child, rule.field, childId),
    }).toEqual(EXPECTED.get(rule.rule)?.(rule, parentId));
    // A row of another parent is never touched.
    await expect(linkOf(rule.child, rule.field, siblingId)).resolves.toBe(otherId);
  });

  it('applies the rules of what it cascades to, all the way down', async () => {
    const userId = await seed('user');
    const topicId = await seed('boardTopic', { creatorId: userId });
    const messageId = await seed('boardMessage', { topicId });
    const voteId = await seed('boardVote', { messageId, topicId });

    await applyDeleteRules(connection, 'user', { _id: userId }, REFUSING);

    await expect(
      Promise.all([
        isStored('boardTopic', topicId),
        isStored('boardMessage', messageId),
        isStored('boardVote', voteId),
      ])
    ).resolves.toEqual([false, false, false]);
  });

  it('removes every record matched, and answers how many went', async () => {
    const playlistIds = [await seed('playlist'), await seed('playlist')];
    const itemId = await seed('playlistItem', { playlistId: playlistIds[0] });

    const removed = await applyDeleteRules(
      connection,
      'playlist',
      { _id: { $in: playlistIds } },
      REFUSING
    );

    expect({ removed, itemStored: await isStored('playlistItem', itemId) }).toEqual({
      removed: 2,
      itemStored: false,
    });
  });

  it('answers 0 when nothing matches', async () => {
    await expect(
      applyDeleteRules(connection, 'playlist', { title: `${prefix}no such playlist` }, REFUSING)
    ).resolves.toBe(0);
  });

  it('unlinks the rows that point at a row its cascade removes', async () => {
    const releaseId = await seed('release');
    const digitalFormatId = await seed('releaseDigitalFormat', { releaseId });
    const featuredId = await seed('featuredArtist', { digitalFormatId });

    await applyDeleteRules(connection, 'release', { _id: releaseId }, REFUSING);

    await expect(linkOf('featuredArtist', 'digitalFormatId', featuredId)).resolves.toBeNull();
  });

  // No transaction here: every rule is read before the first write, so a
  // refusal has removed nothing by itself.
  it('keeps every record matched when a rule refuses one of them', async () => {
    const videoIds = [await seed('video'), await seed('video')];
    const creditId = await seed('videoArtist', { videoId: videoIds[0] });

    const outcome = await outcomeOf(() =>
      applyDeleteRules(connection, 'video', { _id: { $in: videoIds } }, REFUSING)
    );

    expect({
      refused: Reflect.get(Object(outcome), 'name'),
      stored: await Promise.all(videoIds.map((id) => isStored('video', id))),
      credit: await linkOf('videoArtist', 'videoId', creditId),
    }).toEqual({ refused: 'DeleteRefusedError', stored: [true, true], credit: videoIds[0] });
  });

  // The ban refuses the delete of a user whose playlists would be removed
  // and whose downloads would be unlinked.
  it('leaves every other rule unapplied when one refuses the delete', async () => {
    const userId = await seed('user');
    const playlistId = await seed('playlist', { ownerId: userId });
    const itemId = await seed('playlistItem', { playlistId });
    const eventId = await seed('downloadEvent', { userId });
    const banId = await seed('bannedIdentity', { bannedByAdminId: userId });

    const outcome = await outcomeOf(() =>
      applyDeleteRules(connection, 'user', { _id: userId }, REFUSING)
    );

    expect({
      refused: Reflect.get(Object(outcome), 'name'),
      userStored: await isStored('user', userId),
      playlist: await linkOf('playlist', 'ownerId', playlistId),
      item: await linkOf('playlistItem', 'playlistId', itemId),
      event: await linkOf('downloadEvent', 'userId', eventId),
      ban: await linkOf('bannedIdentity', 'bannedByAdminId', banId),
    }).toEqual({
      refused: 'DeleteRefusedError',
      userStored: true,
      playlist: userId,
      item: playlistId,
      event: userId,
      ban: userId,
    });
  });

  // A cascade two levels deep and a set null: a write that left the session
  // out would outlive the transaction.
  it('writes in the session it is given, so the caller’s failure undoes all of it', async () => {
    const userId = await seed('user');
    const playlistId = await seed('playlist', { ownerId: userId });
    const itemId = await seed('playlistItem', { playlistId });
    const eventId = await seed('downloadEvent', { userId });
    const failure = new Error('refused after the removal');

    const outcome = connection.transaction(async (session) => {
      await applyDeleteRules(
        connection,
        'user',
        { _id: userId },
        { session, onRestrict: 'refuse' }
      );
      throw failure;
    });

    await expect(outcome).rejects.toBe(failure);
    expect({
      userStored: await isStored('user', userId),
      playlist: await linkOf('playlist', 'ownerId', playlistId),
      item: await linkOf('playlistItem', 'playlistId', itemId),
      event: await linkOf('downloadEvent', 'userId', eventId),
    }).toEqual({ userStored: true, playlist: userId, item: playlistId, event: userId });
  });
});
