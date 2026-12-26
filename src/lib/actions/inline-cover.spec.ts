/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { gateAction } from '@/lib/auth/action-gate';
import { FeaturedArtistsService } from '@/lib/services/featured-artists-service';
import { ReleaseService } from '@/lib/services/release-service';
import { logSecurityEvent } from '@/lib/utils/audit-log';
import type { FeaturedArtistActionInput } from '@/lib/validation/create-featured-artist-schema';
import type { ReleaseActionInput } from '@/lib/validation/create-release-schema';

import { createFeaturedArtistAction } from './create-featured-artist-action';
import { createReleaseAction } from './create-release-action';
import { updateFeaturedArtistAction } from './update-featured-artist-action';
import { updateReleaseAction } from './update-release-action';

// What the four form actions do with an inline (`data:`) cover (#988). The
// input reader and the schemas are real; the services are the boundary.

vi.mock('server-only', () => ({}));
vi.mock('next/cache');
vi.mock('@/lib/services/release-service');
vi.mock('@/lib/services/featured-artists-service');
vi.mock('@/lib/utils/audit-log');
vi.mock('@/lib/auth/action-gate');

const ID = '507f1f77bcf86cd799439011';
const OTHER_ID = '507f1f77bcf86cd799439022';
const URL_COVER = 'https://cdn.example.com/media/releases/1/cover.webp';
const STORED_INLINE = `data:image/jpeg;base64,${'A'.repeat(4000)}`;
const NOT_HTTP = 'Cover art must be an HTTP(S) URL';
const TOO_LONG = 'Cover art URL must be at most 2048 characters';

/** Covers no write may store, with the message each is refused with. */
const REFUSED: Array<[string, string]> = [
  ['data:image/png;base64,iVBORw0KGgo=', NOT_HTTP],
  ['DATA:image/png;base64,iVBORw0KGgo=', NOT_HTTP],
  ['data:image/svg+xml,%3Csvg%3E%3C/svg%3E', NOT_HTTP],
  ['blob:https://example.com/3f2a', NOT_HTTP],
  ['javascript:alert(1)', NOT_HTTP],
];

const releaseInput = (coverArt: string): ReleaseActionInput => ({
  title: 'Album',
  releasedOn: '2024-01-15',
  coverArt,
  formats: ['DIGITAL'],
  artistIds: [OTHER_ID],
});

const featuredInput = (coverArt: string): FeaturedArtistActionInput => ({
  displayName: 'Alpha',
  coverArt,
  position: 1,
  digitalFormatId: OTHER_ID,
  releaseId: OTHER_ID,
  artistIds: [OTHER_ID],
});

const storesRelease = (coverArt: string): void => {
  vi.mocked(ReleaseService.getReleaseById).mockResolvedValue({
    success: true,
    data: { id: ID, coverArt },
  } as never);
};

const storesFeaturedArtist = (coverArt: string | null): void => {
  vi.mocked(FeaturedArtistsService.getFeaturedArtistById).mockResolvedValue({
    success: true,
    data: { id: ID, coverArt },
  } as never);
};

const written = { success: true, data: { id: ID } } as never;

beforeEach(() => {
  vi.mocked(gateAction).mockResolvedValue({
    success: true,
    session: { user: { id: 'admin-1' } } as never,
  });
  vi.mocked(ReleaseService.createRelease).mockResolvedValue(written);
  vi.mocked(ReleaseService.updateRelease).mockResolvedValue(written);
  vi.mocked(FeaturedArtistsService.createFeaturedArtist).mockResolvedValue(written);
  vi.mocked(FeaturedArtistsService.updateFeaturedArtist).mockResolvedValue(written);
  storesRelease(URL_COVER);
  storesFeaturedArtist(URL_COVER);
});

describe('creating a release or a featured artist', () => {
  // The create action reports no field errors; its form checks the same schema first.
  it.each(REFUSED)('refuses %s as the cover of a release', async (coverArt) => {
    const result = await createReleaseAction(releaseInput(coverArt));

    expect(result.success).toBe(false);
    expect(ReleaseService.createRelease).not.toHaveBeenCalled();
  });

  it.each(REFUSED)('refuses %s as the cover of a featured artist', async (coverArt, message) => {
    const result = await createFeaturedArtistAction(featuredInput(coverArt));

    expect(result).toMatchObject({ success: false, errors: { coverArt: [message] } });
    expect(FeaturedArtistsService.createFeaturedArtist).not.toHaveBeenCalled();
  });

  it('creates a featured artist without a cover', async () => {
    const result = await createFeaturedArtistAction(featuredInput(''));

    expect(result.success).toBe(true);
  });
});

describe('saving a release', () => {
  const lastWrite = () => vi.mocked(ReleaseService.updateRelease).mock.calls[0][1];

  it.each(REFUSED)('refuses %s when the release stores another cover', async (cover, message) => {
    const result = await updateReleaseAction(ID, releaseInput(cover));

    expect(result).toMatchObject({ success: false, errors: { coverArt: [message] } });
    expect(ReleaseService.updateRelease).not.toHaveBeenCalled();
  });

  it('refuses an inline cover that differs from the stored one', async () => {
    storesRelease(STORED_INLINE);

    const result = await updateReleaseAction(ID, releaseInput(`${STORED_INLINE}B`));

    expect(result).toMatchObject({ success: false, errors: { coverArt: [TOO_LONG] } });
    expect(ReleaseService.updateRelease).not.toHaveBeenCalled();
  });

  it('saves the other fields and leaves the inline cover the release stores', async () => {
    storesRelease(STORED_INLINE);

    const result = await updateReleaseAction(ID, releaseInput(STORED_INLINE));

    expect(result.success).toBe(true);
    expect(lastWrite()).toMatchObject({ title: 'Album' });
    expect(lastWrite().coverArt).toBeUndefined();
  });

  it('does not report the cover it left as an updated field', async () => {
    storesRelease(STORED_INLINE);

    await updateReleaseAction(ID, releaseInput(STORED_INLINE));

    expect(vi.mocked(logSecurityEvent).mock.calls.map(([{ metadata }]) => metadata)).toEqual([
      expect.objectContaining({ updatedFields: ['title', 'releasedOn', 'formats', 'artistIds'] }),
    ]);
  });

  it('still checks the other fields when the stored inline cover is kept', async () => {
    storesRelease(STORED_INLINE);

    const result = await updateReleaseAction(ID, { ...releaseInput(STORED_INLINE), title: '' });

    expect(result).toMatchObject({ success: false, errors: { title: ['Title is required'] } });
  });

  it('replaces a stored inline cover with a URL, without reading the release', async () => {
    storesRelease(STORED_INLINE);

    const result = await updateReleaseAction(ID, releaseInput(URL_COVER));

    expect(result.success).toBe(true);
    expect(lastWrite().coverArt).toBe(URL_COVER);
    expect(ReleaseService.getReleaseById).not.toHaveBeenCalled();
  });

  it('says so when the release is gone', async () => {
    vi.mocked(ReleaseService.getReleaseById).mockResolvedValue({
      success: false,
      error: 'Release not found',
      code: 'NOT_FOUND',
    });

    const result = await updateReleaseAction(ID, releaseInput(STORED_INLINE));

    expect(result).toMatchObject({ success: false, errors: { general: ['Release not found'] } });
    expect(ReleaseService.updateRelease).not.toHaveBeenCalled();
  });

  it('answers a failed save when the stored cover cannot be read', async () => {
    vi.mocked(ReleaseService.getReleaseById).mockResolvedValue({
      success: false,
      error: 'Failed to retrieve release',
      code: 'UNAVAILABLE',
    });

    const result = await updateReleaseAction(ID, releaseInput(STORED_INLINE));

    expect(result).toMatchObject({
      success: false,
      errors: { general: ['Failed to update release'] },
    });
    expect(ReleaseService.updateRelease).not.toHaveBeenCalled();
  });
});

describe('saving a featured artist', () => {
  const lastWrite = () => vi.mocked(FeaturedArtistsService.updateFeaturedArtist).mock.calls[0][1];

  it.each(REFUSED)('refuses %s when the row stores another cover', async (coverArt, message) => {
    const result = await updateFeaturedArtistAction(ID, featuredInput(coverArt));

    expect(result).toMatchObject({ success: false, errors: { coverArt: [message] } });
    expect(FeaturedArtistsService.updateFeaturedArtist).not.toHaveBeenCalled();
  });

  it('refuses an inline cover for a row that stores none', async () => {
    storesFeaturedArtist(null);

    const result = await updateFeaturedArtistAction(ID, featuredInput(REFUSED[0][0]));

    expect(result.success).toBe(false);
  });

  it('saves the other fields and leaves the inline cover the row stores', async () => {
    storesFeaturedArtist(STORED_INLINE);

    const result = await updateFeaturedArtistAction(ID, featuredInput(STORED_INLINE));

    expect(result.success).toBe(true);
    expect(lastWrite()).toMatchObject({ displayName: 'Alpha' });
    expect(lastWrite().coverArt).toBeUndefined();
  });

  it('clears the cover when the admin removed it', async () => {
    storesFeaturedArtist(STORED_INLINE);

    await updateFeaturedArtistAction(ID, featuredInput(''));

    expect(lastWrite().coverArt).toBeNull();
  });

  it('says so when the featured artist is gone', async () => {
    vi.mocked(FeaturedArtistsService.getFeaturedArtistById).mockResolvedValue({
      success: false,
      error: 'Featured artist not found',
      code: 'NOT_FOUND',
    });

    const result = await updateFeaturedArtistAction(ID, featuredInput(STORED_INLINE));

    expect(result).toMatchObject({
      success: false,
      errors: { general: ['Featured artist not found'] },
    });
    expect(FeaturedArtistsService.updateFeaturedArtist).not.toHaveBeenCalled();
  });
});
