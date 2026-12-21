/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { FAKE_SESSION, fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';
import { ARTIST_ID, DATE_ID, HEADLINER_ID, storedHeadliner } from '@/test-utils/tour-rows';

import { TourDateRepository } from './tour-date-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const headliners = fakeModel();
const SECOND_HEADLINER = '507f1f77bcf86cd799439034';
const SET_TIME = new Date('2026-06-01T21:00:00.000Z');
const NOT_FOUND = Object.assign(new Error('none'), { name: 'DocumentNotFoundError' });

describe('TourDateRepository headliners', () => {
  beforeEach(() => {
    useFakeModels({ tourDateHeadliner: headliners });
  });

  describe('updateHeadlinerSetTime', () => {
    it.each([
      ['sets', SET_TIME],
      ['clears', null],
    ])('%s the set time of a headliner', async (_does, setTime) => {
      const updating = fakeQuery({ matchedCount: 1 });
      headliners.updateOne.mockReturnValueOnce(updating);

      await TourDateRepository.updateHeadlinerSetTime(HEADLINER_ID, setTime);

      expect([headliners.updateOne.mock.calls, updating.chain]).toEqual([
        [[{ _id: HEADLINER_ID }, { $set: { setTime } }]],
        [['orFail']],
      ]);
    });
  });

  describe('updateHeadlinerSetTimeByTourDateAndArtist', () => {
    it.each([
      [
        'bills the artist, even at the time already set',
        { matchedCount: 1, modifiedCount: 0 },
        true,
      ],
      ['does not', { matchedCount: 0, modifiedCount: 0 }, false],
    ])('answers whether the date %s', async (_case, result, billed) => {
      headliners.updateMany.mockReturnValueOnce(fakeQuery(result));

      expect(
        await TourDateRepository.updateHeadlinerSetTimeByTourDateAndArtist(
          DATE_ID,
          ARTIST_ID,
          SET_TIME
        )
      ).toBe(billed);
      expect(headliners.updateMany.mock.calls).toEqual([
        [{ tourDateId: DATE_ID, artistId: ARTIST_ID }, { $set: { setTime: SET_TIME } }],
      ]);
    });
  });

  describe('removeHeadliner', () => {
    it('deletes the headliner', async () => {
      const deleting = fakeQuery(storedHeadliner());
      headliners.findOneAndDelete.mockReturnValueOnce(deleting);

      await TourDateRepository.removeHeadliner(HEADLINER_ID);

      expect([headliners.findOneAndDelete.mock.calls, deleting.chain]).toEqual([
        [[{ _id: HEADLINER_ID }]],
        [['orFail'], ['lean']],
      ]);
    });

    it('is NOT_FOUND when no headliner has the id', async () => {
      headliners.findOneAndDelete.mockReturnValueOnce(fakeQuery(null, NOT_FOUND));

      await expect(TourDateRepository.removeHeadliner(HEADLINER_ID)).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    });
  });

  describe('removeHeadlinerByTourDateAndArtist', () => {
    it.each([
      ['billed the artist', 1, true],
      ['did not', 0, false],
    ])('answers whether the date %s', async (_case, deletedCount, billed) => {
      headliners.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount }));

      expect(await TourDateRepository.removeHeadlinerByTourDateAndArtist(DATE_ID, ARTIST_ID)).toBe(
        billed
      );
      expect(headliners.deleteMany.mock.calls).toEqual([
        [{ tourDateId: DATE_ID, artistId: ARTIST_ID }],
      ]);
    });
  });

  describe('reorderHeadliners', () => {
    it('gives each headliner its place, in one transaction', async () => {
      const moves = [fakeQuery({ matchedCount: 1 }), fakeQuery({ matchedCount: 1 })];
      moves.forEach((moving) => headliners.updateOne.mockReturnValueOnce(moving));

      await TourDateRepository.reorderHeadliners(DATE_ID, [HEADLINER_ID, SECOND_HEADLINER]);

      expect(headliners.updateOne.mock.calls).toEqual([
        [{ _id: HEADLINER_ID }, { $set: { sortOrder: 0 } }],
        [{ _id: SECOND_HEADLINER }, { $set: { sortOrder: 1 } }],
      ]);
      expect(moves.map(({ chain }) => chain)).toEqual(
        moves.map(() => [['session', FAKE_SESSION], ['orFail']])
      );
    });

    it('writes nothing when given no headliners', async () => {
      await TourDateRepository.reorderHeadliners(DATE_ID, []);

      expect(headliners.updateOne).not.toHaveBeenCalled();
    });
  });
});
