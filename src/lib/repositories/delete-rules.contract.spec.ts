/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { DataError } from '@/lib/types/domain/errors';
import { countRows, readDocument } from '@/test-utils/contract-db/contract-database';
import {
  DELETE_RULES,
  type DeleteRule,
  type DeleteRuleKind,
} from '@/test-utils/contract-db/delete-rules';
import {
  schemaDeleteRules,
  type SchemaDeleteRule,
} from '@/test-utils/contract-db/library-delete-rules';
import {
  deleteManyThroughLibrary,
  deleteThroughLibrary,
} from '@/test-utils/contract-db/library-deletes';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';
import type { ContractModel } from '@/test-utils/contract-db/stored-rows';

// Contract: what becomes of the rows that point at a record when the record is
// deleted, for every relation in the schema (ADR-0036). MongoDB enforces none
// of it; the library does, so the next one has to do the same. Each case
// stores its own rows, and reads no others. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;

const { seed, removeSeeded } = sampleSeeder(prefix);

/** What a row's link reads now: the row it names, null, or that the row is gone. */
const linkOf = async ({ child, field }: DeleteRule, id: string): Promise<string | null> => {
  const document = await readDocument(child, id);
  const link: unknown = document === null ? 'row gone' : Reflect.get(document, field);
  return link === null ? null : String(link);
};

/** How a delete ended: `deleted`, or the code it was refused with. */
const outcomeOf = async (write: () => Promise<unknown>): Promise<string> => {
  try {
    await write();
    return 'deleted';
  } catch (error) {
    return error instanceof DataError ? error.code : String(error);
  }
};

const isStored = async (model: ContractModel, id: string): Promise<boolean> =>
  (await countRows<ContractModel>(model, { id })) === 1;

/** What a delete left: how it ended, whether the parent stays, and the child's link. */
interface Aftermath {
  outcome: string;
  parentStored: boolean;
  link: string | null;
}

const EXPECTED: Record<DeleteRuleKind, (parentId: string) => Aftermath> = {
  cascade: () => ({ outcome: 'deleted', parentStored: false, link: 'row gone' }),
  restrict: (parentId) => ({ outcome: 'VALIDATION', parentStored: true, link: parentId }),
  'set null': () => ({ outcome: 'deleted', parentStored: false, link: null }),
};

const expectationOf = (rule: DeleteRuleKind, parentId: string): Aftermath =>
  Reflect.get(EXPECTED, rule)(parentId);

const describeRule = ({ parent, child, field, rule }: SchemaDeleteRule): string =>
  `${child}.${field} -> ${parent}: ${rule}`;

const CASES = DELETE_RULES.map((written) => ({ name: describeRule(written), written }));

const ruleOf = (child: ContractModel, field: string): DeleteRule => {
  const rule = DELETE_RULES.find((each) => each.child === child && each.field === field);
  if (!rule) {
    throw new Error(`No delete rule is written down for ${child}.${field}`);
  }
  return rule;
};

afterAll(removeSeeded);

describe('delete rules (Docker Mongo contract)', () => {
  it('are written down for every relation in the schema, and no other', () => {
    expect(DELETE_RULES.map(describeRule).sort()).toEqual(
      schemaDeleteRules().map(describeRule).sort()
    );
  });

  it.each(CASES)('$name', async ({ written }) => {
    const parentId = await seed(written.parent);
    const otherId = await seed(written.parent);
    const childId = await seed(written.child, { [written.field]: parentId });
    const siblingId = await seed(written.child, { [written.field]: otherId });

    const outcome = await outcomeOf(() => deleteThroughLibrary(written.parent, parentId));

    expect({
      outcome,
      parentStored: await isStored(written.parent, parentId),
      link: await linkOf(written, childId),
    }).toEqual(expectationOf(written.rule, parentId));
    // A row of another parent is never touched.
    await expect(linkOf(written, siblingId)).resolves.toBe(otherId);
  });

  it.each([
    ['cascade', ruleOf('playlistItem', 'playlistId')],
    ['restrict', ruleOf('videoArtist', 'videoId')],
    ['set null', ruleOf('url', 'artistId')],
  ])('hold for a delete of several rows at once: %s', async (_kind, rule) => {
    const parentId = await seed(rule.parent);
    const childlessId = await seed(rule.parent);
    const childId = await seed(rule.child, { [rule.field]: parentId });

    const outcome = await outcomeOf(() =>
      deleteManyThroughLibrary<ContractModel>(rule.parent, { id: [parentId, childlessId] })
    );

    const expected = expectationOf(rule.rule, parentId);
    expect({
      outcome,
      parentStored: await isStored(rule.parent, parentId),
      link: await linkOf(rule, childId),
    }).toEqual(expected);
    // One refused row keeps the others from being deleted too.
    await expect(isStored(rule.parent, childlessId)).resolves.toBe(expected.parentStored);
  });
});

describe('a delete that reaches further than the rows it names', () => {
  it('follows a cascade down to the rows under the rows it removes', async () => {
    const topicId = await seed('boardTopic');
    const messageId = await seed('boardMessage', { topicId });
    const rows = [
      { model: 'boardTopic', id: topicId },
      { model: 'boardMessage', id: messageId },
      { model: 'boardVote', id: await seed('boardVote', { messageId }) },
      { model: 'boardAttachment', id: await seed('boardAttachment', { messageId }) },
    ] as const;

    await deleteThroughLibrary('boardTopic', topicId);

    const stored = await Promise.all(rows.map(({ model, id }) => isStored(model, id)));
    expect(stored).toEqual([false, false, false, false]);
  });

  it('unlinks the rows that point at a row its cascade removes', async () => {
    const releaseId = await seed('release');
    const digitalFormatId = await seed('releaseDigitalFormat', { releaseId });
    const featuredId = await seed('featuredArtist', { digitalFormatId });

    await deleteThroughLibrary('release', releaseId);

    await expect(
      linkOf(ruleOf('featuredArtist', 'digitalFormatId'), featuredId)
    ).resolves.toBeNull();
  });

  // Prisma applies a user's rules one relation at a time, and by the time it
  // meets the ban it has deleted the playlist or unlinked the event: the
  // commands it sent on 2026-12-20 show both. None of it is kept.
  it.each([
    ['one row', (id: string) => deleteThroughLibrary('user', id)],
    ['several rows', (id: string) => deleteManyThroughLibrary('user', { id: [id] })],
  ])('leaves everything as it was when a rule refuses it: %s', async (_size, deleteUser) => {
    const userId = await seed('user');
    const playlistId = await seed('playlist', { ownerId: userId });
    const itemId = await seed('playlistItem', { playlistId });
    const eventId = await seed('downloadEvent', { userId });
    await seed('bannedIdentity', { bannedByAdminId: userId });

    const outcome = await outcomeOf(() => deleteUser(userId));

    expect({
      outcome,
      user: await isStored('user', userId),
      playlist: await linkOf(ruleOf('playlist', 'ownerId'), playlistId),
      item: await linkOf(ruleOf('playlistItem', 'playlistId'), itemId),
      event: await linkOf(ruleOf('downloadEvent', 'userId'), eventId),
    }).toEqual({
      outcome: 'VALIDATION',
      user: true,
      playlist: userId,
      item: playlistId,
      event: userId,
    });
  });
});
