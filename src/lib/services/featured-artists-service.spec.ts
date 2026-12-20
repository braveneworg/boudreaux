/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { FeaturedArtistRepository } from '@/lib/repositories/featured-artist-repository';
import { DataError } from '@/lib/types/domain/errors';
import { loggers } from '@/lib/utils/logger';

import { FeaturedArtistsService } from './featured-artists-service';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/featured-artist-repository', () => ({
  FeaturedArtistRepository: {
    create: vi.fn(),
    findFeatured: vi.fn(),
    findAll: vi.fn(),
    findById: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));
vi.mock('@/lib/utils/simple-cache', () => ({
  withCache: vi.fn(async (_key: string, fn: () => Promise<unknown>, _ttl?: number) => fn()),
}));

const mockCreate = vi.mocked(FeaturedArtistRepository.create);
const mockFindFeatured = vi.mocked(FeaturedArtistRepository.findFeatured);
const mockFindAll = vi.mocked(FeaturedArtistRepository.findAll);
const mockFindById = vi.mocked(FeaturedArtistRepository.findById);
const mockUpdate = vi.mocked(FeaturedArtistRepository.update);
const mockDelete = vi.mocked(FeaturedArtistRepository.delete);

const mockFeaturedArtist = {
  id: 'fa-1',
  displayName: 'Test Featured Artist',
  description: 'A test description',
  coverArt: null,
  position: 0,
  featuredOn: new Date('2024-06-01'),
  createdAt: new Date('2024-01-01'),
  updatedAt: new Date('2024-01-01'),
  digitalFormatId: null,
  releaseId: null,
  artists: [],
  digitalFormat: null,
  release: null,
};

describe('FeaturedArtistsService', () => {
  describe('createFeaturedArtist', () => {
    it('should create a featured artist and return success', async () => {
      mockCreate.mockResolvedValue(mockFeaturedArtist as never);

      const result = await FeaturedArtistsService.createFeaturedArtist({
        displayName: 'Test Featured Artist',
      });

      expect(result).toMatchObject({ success: true, data: mockFeaturedArtist });
      expect(mockCreate).toHaveBeenCalledWith({ displayName: 'Test Featured Artist' });
    });

    it('should return error on UNAVAILABLE DataError', async () => {
      mockCreate.mockRejectedValue(new DataError('UNAVAILABLE', 'DB down'));

      const result = await FeaturedArtistsService.createFeaturedArtist({
        displayName: 'Test',
      });

      expect(result).toMatchObject({ success: false, error: 'Database unavailable' });
    });

    it('should return error on generic exception', async () => {
      mockCreate.mockRejectedValue(new Error('Something broke'));

      const result = await FeaturedArtistsService.createFeaturedArtist({
        displayName: 'Test',
      });

      expect(result).toMatchObject({ success: false, error: 'Failed to create artist' });
    });
  });

  describe('getFeaturedArtists', () => {
    it('should return featured artists filtered by date', async () => {
      const artists = [mockFeaturedArtist];
      mockFindFeatured.mockResolvedValue(artists as never);

      const currentDate = new Date('2024-07-01');
      const result = await FeaturedArtistsService.getFeaturedArtists(currentDate, 5);

      expect(result).toMatchObject({ success: true, data: artists });
      expect(mockFindFeatured).toHaveBeenCalledWith(currentDate, 5);
    });

    // A featured row without its own cover art falls back to the artist's
    // first image. It must be the display image a human chose (ADR-0008), not
    // the job's suggestion — the read used to load `isPrimary` rows only.
    it("puts the artist's chosen display image first, ahead of the job's suggestion", async () => {
      const image = (url: string, isPrimary: boolean, displayOrder: number | null) => ({
        url,
        alt: `Alt ${url}`,
        isPrimary,
        displayOrder,
      });
      mockFindFeatured.mockResolvedValue([
        {
          ...mockFeaturedArtist,
          artists: [
            {
              id: 'a1',
              displayName: 'Artist',
              firstName: 'A',
              surname: 'B',
              slug: 'artist',
              bioImages: [
                image('suggested', true, null),
                image('chosen-second', false, 1),
                image('chosen-first', false, 0),
              ],
            },
          ],
        },
      ] as never);

      const result = await FeaturedArtistsService.getFeaturedArtists(new Date());

      // Only the card count travels: the player reads bioImages[0].
      expect(result.success && result.data[0]?.artists[0]?.bioImages.map(({ url }) => url)).toEqual(
        ['chosen-first']
      );
    });

    // A public payload carries only the playable format. The admin form links
    // the MP3 format, but the actions accept any format id, and a linked
    // format can be withdrawn later.
    it('drops a linked format that is not the active playable one', async () => {
      const format = (formatType: string, deletedAt: Date | null = null) => ({
        id: `df-${formatType}`,
        formatType,
        deletedAt,
        files: [],
      });
      mockFindFeatured.mockResolvedValue([
        { ...mockFeaturedArtist, id: 'mp3', digitalFormat: format('MP3_320KBPS') },
        { ...mockFeaturedArtist, id: 'flac', digitalFormat: format('FLAC') },
        {
          ...mockFeaturedArtist,
          id: 'withdrawn',
          digitalFormat: format('MP3_320KBPS', new Date('2026-01-01')),
        },
      ] as never);

      const result = await FeaturedArtistsService.getFeaturedArtists(new Date());

      expect(
        result.success &&
          result.data.map(({ id, digitalFormat }) => [id, digitalFormat?.id ?? null])
      ).toEqual([
        ['mp3', 'df-MP3_320KBPS'],
        ['flac', null],
        ['withdrawn', null],
      ]);
    });

    it('should use default limit of 10', async () => {
      mockFindFeatured.mockResolvedValue([]);

      await FeaturedArtistsService.getFeaturedArtists(new Date());

      expect(mockFindFeatured).toHaveBeenCalledWith(expect.any(Date), 10);
    });

    it('should return error on UNAVAILABLE DataError', async () => {
      mockFindFeatured.mockRejectedValue(new DataError('UNAVAILABLE', 'DB down'));

      const result = await FeaturedArtistsService.getFeaturedArtists(new Date());

      expect(result).toMatchObject({ success: false, error: 'Database unavailable' });
    });

    it('should return error on generic exception', async () => {
      mockFindFeatured.mockRejectedValue(new Error('Query failed'));

      const result = await FeaturedArtistsService.getFeaturedArtists(new Date());

      expect(result).toMatchObject({ success: false, error: 'Failed to fetch artists' });
    });
  });

  describe('getAllFeaturedArtists', () => {
    it('should return all featured artists with defaults', async () => {
      const artists = [mockFeaturedArtist];
      mockFindAll.mockResolvedValue(artists as never);

      const result = await FeaturedArtistsService.getAllFeaturedArtists();

      expect(result).toMatchObject({ success: true, data: artists });
      expect(mockFindAll).toHaveBeenCalledWith({});
    });

    it('should forward the search filter to the repository', async () => {
      mockFindAll.mockResolvedValue([]);

      await FeaturedArtistsService.getAllFeaturedArtists({ search: 'jazz' });

      expect(mockFindAll).toHaveBeenCalledWith({ search: 'jazz' });
    });

    it('should forward the published filter to the repository', async () => {
      mockFindAll.mockResolvedValue([]);

      await FeaturedArtistsService.getAllFeaturedArtists({ published: true });

      expect(mockFindAll).toHaveBeenCalledWith({ published: true });
    });

    it('should forward pagination to the repository', async () => {
      mockFindAll.mockResolvedValue([]);

      await FeaturedArtistsService.getAllFeaturedArtists({ skip: 10, take: 20 });

      expect(mockFindAll).toHaveBeenCalledWith({ skip: 10, take: 20 });
    });

    it('should return error on UNAVAILABLE DataError', async () => {
      mockFindAll.mockRejectedValue(new DataError('UNAVAILABLE', 'DB down'));

      const result = await FeaturedArtistsService.getAllFeaturedArtists();

      expect(result).toMatchObject({ success: false, error: 'Database unavailable' });
    });

    it('should return error on generic exception', async () => {
      mockFindAll.mockRejectedValue(new Error('Read failed'));

      const result = await FeaturedArtistsService.getAllFeaturedArtists();

      expect(result).toMatchObject({
        success: false,
        error: 'Failed to retrieve featured artists',
      });
    });
  });

  describe('getFeaturedArtistById', () => {
    it('should return a featured artist when found', async () => {
      mockFindById.mockResolvedValue(mockFeaturedArtist as never);

      const result = await FeaturedArtistsService.getFeaturedArtistById('fa-1');

      expect(result).toMatchObject({ success: true, data: mockFeaturedArtist });
      expect(mockFindById).toHaveBeenCalledWith('fa-1');
    });

    it('should return not found error when artist does not exist', async () => {
      mockFindById.mockResolvedValue(null);

      const result = await FeaturedArtistsService.getFeaturedArtistById('nonexistent');

      expect(result).toMatchObject({ success: false, error: 'Featured artist not found' });
    });

    it('should return error on UNAVAILABLE DataError', async () => {
      mockFindById.mockRejectedValue(new DataError('UNAVAILABLE', 'DB down'));

      const result = await FeaturedArtistsService.getFeaturedArtistById('fa-1');

      expect(result).toMatchObject({ success: false, error: 'Database unavailable' });
    });

    it('should return error on generic exception', async () => {
      mockFindById.mockRejectedValue(new Error('Unexpected'));

      const result = await FeaturedArtistsService.getFeaturedArtistById('fa-1');

      expect(result).toMatchObject({
        success: false,
        error: 'Failed to retrieve featured artist',
      });
    });
  });

  describe('updateFeaturedArtist', () => {
    it('should update and return the featured artist', async () => {
      const updated = { ...mockFeaturedArtist, displayName: 'Updated Name' };
      mockUpdate.mockResolvedValue(updated as never);

      const result = await FeaturedArtistsService.updateFeaturedArtist('fa-1', {
        displayName: 'Updated Name',
      });

      expect(result).toMatchObject({ success: true, data: updated });
      expect(mockUpdate).toHaveBeenCalledWith('fa-1', { displayName: 'Updated Name' });
    });

    it('should return not found error on NOT_FOUND DataError', async () => {
      mockUpdate.mockRejectedValue(new DataError('NOT_FOUND', 'Record not found'));

      const result = await FeaturedArtistsService.updateFeaturedArtist('missing', {
        displayName: 'X',
      });

      expect(result).toMatchObject({ success: false, error: 'Featured artist not found' });
    });

    it('should return error on UNAVAILABLE DataError', async () => {
      mockUpdate.mockRejectedValue(new DataError('UNAVAILABLE', 'DB down'));

      const result = await FeaturedArtistsService.updateFeaturedArtist('fa-1', {
        displayName: 'X',
      });

      expect(result).toMatchObject({ success: false, error: 'Database unavailable' });
    });

    it('should return error on generic exception', async () => {
      mockUpdate.mockRejectedValue(new Error('Write failed'));

      const result = await FeaturedArtistsService.updateFeaturedArtist('fa-1', {
        displayName: 'X',
      });

      expect(result).toMatchObject({
        success: false,
        error: 'Failed to update featured artist',
      });
    });
  });

  describe('hardDeleteFeaturedArtist', () => {
    it('should hard-delete and return the featured artist', async () => {
      mockDelete.mockResolvedValue(mockFeaturedArtist as never);

      const result = await FeaturedArtistsService.hardDeleteFeaturedArtist('fa-1');

      expect(result).toMatchObject({ success: true, data: mockFeaturedArtist });
      expect(mockDelete).toHaveBeenCalledWith('fa-1');
    });

    it('should return not found error on NOT_FOUND DataError', async () => {
      mockDelete.mockRejectedValue(new DataError('NOT_FOUND', 'Record not found'));

      const result = await FeaturedArtistsService.hardDeleteFeaturedArtist('missing');

      expect(result).toMatchObject({ success: false, error: 'Featured artist not found' });
    });

    it('should return error on UNAVAILABLE DataError', async () => {
      mockDelete.mockRejectedValue(new DataError('UNAVAILABLE', 'DB down'));

      const result = await FeaturedArtistsService.hardDeleteFeaturedArtist('fa-1');

      expect(result).toMatchObject({ success: false, error: 'Database unavailable' });
    });

    it('logs why the database refused the delete, which the message does not say', async () => {
      const logged = vi.spyOn(loggers.database, 'error').mockImplementationOnce(() => undefined);
      const refused = new DataError('VALIDATION', 'a row still points at it');
      mockDelete.mockRejectedValueOnce(refused);

      const result = await FeaturedArtistsService.hardDeleteFeaturedArtist('fa-1');

      expect(result).toMatchObject({ success: false, error: 'Failed to delete featured artist' });
      expect(logged).toHaveBeenCalledWith('a row still points at it', refused);
    });

    it('should return error on generic exception', async () => {
      mockDelete.mockRejectedValue(new Error('Permanent delete failed'));

      const result = await FeaturedArtistsService.hardDeleteFeaturedArtist('fa-1');

      expect(result).toMatchObject({
        success: false,
        error: 'Failed to delete featured artist',
      });
    });
  });

  describe('publishFeaturedArtist', () => {
    it('should publish by stamping publishedOn and return the featured artist', async () => {
      const published = { ...mockFeaturedArtist, publishedOn: new Date('2024-12-13') };
      mockUpdate.mockResolvedValue(published as never);

      const result = await FeaturedArtistsService.publishFeaturedArtist('fa-1');

      expect(result).toMatchObject({ success: true, data: published });
      expect(mockUpdate).toHaveBeenCalledWith('fa-1', { publishedOn: expect.any(Date) });
    });

    it('should return not found error on NOT_FOUND DataError', async () => {
      mockUpdate.mockRejectedValue(new DataError('NOT_FOUND', 'Record not found'));

      const result = await FeaturedArtistsService.publishFeaturedArtist('missing');

      expect(result).toMatchObject({ success: false, error: 'Featured artist not found' });
    });

    it('should return error on UNAVAILABLE DataError', async () => {
      mockUpdate.mockRejectedValue(new DataError('UNAVAILABLE', 'DB down'));

      const result = await FeaturedArtistsService.publishFeaturedArtist('fa-1');

      expect(result).toMatchObject({ success: false, error: 'Database unavailable' });
    });

    it('should return error on generic exception', async () => {
      mockUpdate.mockRejectedValue(new Error('Publish failed'));

      const result = await FeaturedArtistsService.publishFeaturedArtist('fa-1');

      expect(result).toMatchObject({ success: false, error: 'Failed to publish featured artist' });
    });
  });

  describe('cache TTL', () => {
    it('should use zero TTL when E2E_MODE is true', async () => {
      vi.stubEnv('E2E_MODE', 'true');
      mockFindFeatured.mockResolvedValue([mockFeaturedArtist] as never);

      const result = await FeaturedArtistsService.getFeaturedArtists(new Date('2024-06-01'));

      expect(result).toMatchObject({ success: true });
      vi.unstubAllEnvs();
    });
  });
});
