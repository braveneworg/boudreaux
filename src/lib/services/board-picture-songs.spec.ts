/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ReleaseDigitalFormatFileRepository } from '@/lib/repositories/release-digital-format-file-repository';

import { boardPictureSongs } from './board-picture-songs';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/release-digital-format-file-repository', () => ({
  ReleaseDigitalFormatFileRepository: { findPlayableByIds: vi.fn() },
}));
vi.mock('@/lib/utils/cdn-url', () => ({
  buildCdnUrl: (key: string) => `https://cdn.example/${key}`,
}));

const findPlayable = vi.mocked(ReleaseDigitalFormatFileRepository.findPlayableByIds);
const ID = '5'.repeat(24);

interface Artist {
  displayName: string | null;
  firstName: string;
  surname: string;
}

const CESCHI: Artist = { displayName: 'Ceschi', firstName: 'Julio', surname: 'Ramos' };

/** A track file as the repository answers it, by these artists. */
const file = (artists: Artist[], title: string | null = 'Rust') => ({
  id: ID,
  title,
  fileName: '01-rust.mp3',
  s3Key: 'rust.mp3',
  format: {
    release: {
      artistReleases: artists.map((artist, index) => ({
        artist: { id: String(index), publishedOn: new Date(0), deletedOn: null, ...artist },
      })),
    },
  },
});

const songOf = async (stored: ReturnType<typeof file>) => {
  findPlayable.mockResolvedValue([stored] as never);

  return (await boardPictureSongs([ID])).get(ID);
};

describe('boardPictureSongs', () => {
  it('answers a song as a reader hears it', async () => {
    await expect(songOf(file([CESCHI]))).resolves.toEqual({
      id: ID,
      title: 'Rust',
      artistName: 'Ceschi',
      url: 'https://cdn.example/rust.mp3',
    });
  });

  it('names an artist with no display name by their own', async () => {
    const song = await songOf(file([{ ...CESCHI, displayName: null }]));

    expect(song?.artistName).toBe('Julio Ramos');
  });

  it('names a track with no title by its file', async () => {
    expect((await songOf(file([CESCHI], null)))?.title).toBe('01-rust.mp3');
  });

  it('asks once for a song that plays under two pictures, and leaves out one nobody may play', async () => {
    findPlayable.mockResolvedValue([]);

    await expect(boardPictureSongs([ID, ID])).resolves.toEqual(new Map());
    expect(findPlayable.mock.calls).toEqual([[[ID]]]);
  });

  it('asks nothing for no songs', async () => {
    await expect(boardPictureSongs([])).resolves.toEqual(new Map());
    expect(findPlayable).not.toHaveBeenCalled();
  });
});
