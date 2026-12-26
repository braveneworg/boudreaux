/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { extractAudioMetadata, extractTrackMetadata } from './audio-metadata';

const parseBlobMock = vi.fn();

vi.mock('music-metadata', () => ({
  parseBlob: (...args: unknown[]) => parseBlobMock(...args),
}));

const blob = (): File => new File(['data'], 'song.mp3', { type: 'audio/mpeg' });

beforeEach(() => {
  parseBlobMock.mockReset();
});

const pictureOf = (format: string, bytes: number[] = [72, 105]) => ({
  common: { album: 'A', picture: [{ data: new Uint8Array(bytes), format }] },
});

describe('extractAudioMetadata', () => {
  it('returns parsed album, artist, year, label, and cover art when present', async () => {
    parseBlobMock.mockResolvedValue({
      common: {
        album: 'My Album',
        artist: 'Some Artist',
        albumartist: 'Album Artist',
        year: 2024,
        label: ['Label X'],
        picture: [
          {
            data: new Uint8Array([72, 105]), // "Hi"
            format: 'image/jpeg',
          },
        ],
      },
    });

    const result = await extractAudioMetadata(blob());

    expect(result.album).toBe('My Album');
    expect(result.artist).toBe('Some Artist');
    expect(result.albumArtist).toBe('Album Artist');
    expect(result.year).toBe(2024);
    expect(result.label).toBe('Label X');
    expect(result.embeddedCover).toBeInstanceOf(File);
    expect(result.embeddedCover?.type).toBe('image/jpeg');
    await expect(result.embeddedCover?.text()).resolves.toBe('Hi');
  });

  it('returns no data: URL for the embedded picture', async () => {
    parseBlobMock.mockResolvedValue(pictureOf('image/jpeg'));

    const result = await extractAudioMetadata(blob());

    expect(JSON.stringify(result)).not.toContain('data:');
  });

  it.each([
    ['image/jpeg', 'cover.jpg', 'image/jpeg'],
    ['image/png', 'cover.png', 'image/png'],
    ['image/webp', 'cover.webp', 'image/webp'],
    ['image/gif', 'cover.gif', 'image/gif'],
    ['image/jpg', 'cover.jpg', 'image/jpeg'],
    ['IMAGE/PNG', 'cover.png', 'image/png'],
  ])('names a %s picture %s, typed %s', async (format, name, type) => {
    parseBlobMock.mockResolvedValue(pictureOf(format));

    const { embeddedCover } = await extractAudioMetadata(blob());

    expect([embeddedCover?.name, embeddedCover?.type]).toEqual([name, type]);
  });

  it('keeps the type of a picture the cover upload does not take, with no extension', async () => {
    parseBlobMock.mockResolvedValue(pictureOf('image/bmp'));

    const { embeddedCover } = await extractAudioMetadata(blob());

    expect([embeddedCover?.name, embeddedCover?.type]).toEqual(['cover', 'image/bmp']);
  });

  it('skips a picture that holds no bytes', async () => {
    parseBlobMock.mockResolvedValue(pictureOf('image/jpeg', []));

    const result = await extractAudioMetadata(blob());

    expect(result).toEqual({ album: 'A' });
  });

  it('returns an empty object when no metadata fields are populated', async () => {
    parseBlobMock.mockResolvedValue({ common: {} });
    await expect(extractAudioMetadata(blob())).resolves.toEqual({});
  });

  it('skips cover art when picture array is empty', async () => {
    parseBlobMock.mockResolvedValue({ common: { album: 'A', picture: [] } });
    const result = await extractAudioMetadata(blob());
    expect(result.album).toBe('A');
    expect(result.embeddedCover).toBeUndefined();
  });

  it('returns {} on parse error', async () => {
    parseBlobMock.mockRejectedValue(new Error('boom'));
    await expect(extractAudioMetadata(blob())).resolves.toEqual({});
  });
});

describe('extractTrackMetadata', () => {
  it('returns title and rounded duration when available', async () => {
    parseBlobMock.mockResolvedValue({
      common: { title: 'Track 1' },
      format: { duration: 215.6 },
    });

    await expect(extractTrackMetadata(blob())).resolves.toEqual({
      title: 'Track 1',
      duration: 216,
    });
  });

  it('returns undefined duration when format duration is missing', async () => {
    parseBlobMock.mockResolvedValue({
      common: { title: 'Track 1' },
      format: {},
    });

    await expect(extractTrackMetadata(blob())).resolves.toEqual({
      title: 'Track 1',
      duration: undefined,
    });
  });

  it('returns {} on parse error', async () => {
    parseBlobMock.mockRejectedValue(new Error('boom'));
    await expect(extractTrackMetadata(blob())).resolves.toEqual({});
  });
});
