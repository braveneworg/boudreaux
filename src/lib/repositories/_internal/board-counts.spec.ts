/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { recountAround, recountReplies, recountTopic, recountVotes } from './board-counts';
import { boardMessageWhere } from './board-where';

import type { BoardCountClient } from './board-counts';

const TOPIC_ID = 'a'.repeat(24);
const MESSAGE_ID = 'b'.repeat(24);

const client = () => ({
  boardTopic: { update: vi.fn() },
  boardMessage: { count: vi.fn(), update: vi.fn() },
  boardVote: { count: vi.fn() },
});

const asClient = (tx: ReturnType<typeof client>): BoardCountClient =>
  tx as unknown as BoardCountClient;

describe('recountTopic', () => {
  it('stores how many public messages the topic holds', async () => {
    const tx = client();
    tx.boardMessage.count.mockResolvedValueOnce(7);

    await recountTopic(asClient(tx), TOPIC_ID);

    expect(tx.boardMessage.count.mock.calls).toEqual([
      [{ where: { topicId: TOPIC_ID, AND: [boardMessageWhere.public] } }],
    ]);
    expect(tx.boardTopic.update.mock.calls).toEqual([
      [{ where: { id: TOPIC_ID }, data: { replyCount: 7 } }],
    ]);
  });
});

describe('recountReplies', () => {
  it('stores how many public replies the message holds', async () => {
    const tx = client();
    tx.boardMessage.count.mockResolvedValueOnce(3);

    await recountReplies(asClient(tx), MESSAGE_ID);

    expect(tx.boardMessage.count.mock.calls).toEqual([
      [{ where: { parentId: MESSAGE_ID, AND: [boardMessageWhere.public] } }],
    ]);
    expect(tx.boardMessage.update.mock.calls).toEqual([
      [{ where: { id: MESSAGE_ID }, data: { replyCount: 3 } }],
    ]);
  });
});

describe('recountVotes', () => {
  it('stores and answers the votes each way', async () => {
    const tx = client();
    tx.boardVote.count.mockResolvedValueOnce(5).mockResolvedValueOnce(2);

    await expect(recountVotes(asClient(tx), MESSAGE_ID)).resolves.toEqual({
      upCount: 5,
      downCount: 2,
    });
    expect(tx.boardVote.count.mock.calls).toEqual([
      [{ where: { messageId: MESSAGE_ID, value: 1 } }],
      [{ where: { messageId: MESSAGE_ID, value: -1 } }],
    ]);
    expect(tx.boardMessage.update.mock.calls).toEqual([
      [{ where: { id: MESSAGE_ID }, data: { upCount: 5, downCount: 2 } }],
    ]);
  });
});

describe('recountAround', () => {
  it('recounts the topic alone for a message that starts a thread', async () => {
    const tx = client();
    tx.boardMessage.count.mockResolvedValueOnce(1);

    await recountAround(asClient(tx), { topicId: TOPIC_ID, parentId: null });

    expect(tx.boardTopic.update.mock.calls).toEqual([
      [{ where: { id: TOPIC_ID }, data: { replyCount: 1 } }],
    ]);
    expect(tx.boardMessage.update).not.toHaveBeenCalled();
  });

  it('recounts the topic and the message a reply is under', async () => {
    const tx = client();
    tx.boardMessage.count.mockResolvedValueOnce(4).mockResolvedValueOnce(2);

    await recountAround(asClient(tx), { topicId: TOPIC_ID, parentId: MESSAGE_ID });

    expect(tx.boardTopic.update.mock.calls).toEqual([
      [{ where: { id: TOPIC_ID }, data: { replyCount: 4 } }],
    ]);
    expect(tx.boardMessage.update.mock.calls).toEqual([
      [{ where: { id: MESSAGE_ID }, data: { replyCount: 2 } }],
    ]);
  });
});
