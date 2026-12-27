/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { checkPlace, readLiveTopicIds } from './live-check';

const LIVE_IDS = ['t1', 't2'];
const fetchAnswering = (status: number, body: unknown): typeof fetch =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe('readLiveTopicIds', () => {
  it('reads the ids of the topics the live site lists', async () => {
    const fetchFn = fetchAnswering(200, { rows: [{ id: 't1', title: 'x' }, { id: 't2' }] });

    expect(await readLiveTopicIds(fetchFn)).toEqual(LIVE_IDS);
    expect(fetchFn).toHaveBeenCalledWith(
      'https://fakefourrecords.com/api/board/topics?sort=recent&take=40',
      expect.anything()
    );
  });

  it('answers null when the live site does not say', async () => {
    expect(await readLiveTopicIds(fetchAnswering(503, {}))).toBeNull();
    expect(await readLiveTopicIds(fetchAnswering(200, { other: 1 }))).toBeNull();
    expect(await readLiveTopicIds(vi.fn(async () => Promise.reject(new Error('down'))))).toBeNull();
  });
});

describe('checkPlace', () => {
  it('lets a live run on when a topic of the live site is in its database', () => {
    expect(() =>
      checkPlace({ isLive: true, liveIds: LIVE_IDS, storedIds: ['t2', 't9'] })
    ).not.toThrow();
  });

  it('stops a live run whose database is another site’s', () => {
    expect(() => checkPlace({ isLive: true, liveIds: LIVE_IDS, storedIds: ['t9'] })).toThrow(
      'is not the live one'
    );
  });

  it('stops a live run it cannot check', () => {
    expect(() => checkPlace({ isLive: true, liveIds: null, storedIds: ['t1'] })).toThrow(
      'could not be read'
    );
  });

  it('stops any other run whose database is the live one', () => {
    expect(() => checkPlace({ isLive: false, liveIds: LIVE_IDS, storedIds: ['t1'] })).toThrow(
      '--live was not given'
    );
  });

  it('lets a run on Docker on, with or without the live site', () => {
    expect(() => checkPlace({ isLive: false, liveIds: LIVE_IDS, storedIds: [] })).not.toThrow();
    expect(() => checkPlace({ isLive: false, liveIds: null, storedIds: ['t9'] })).not.toThrow();
  });
});
