/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { usePlaylistMediaSearchQuery } from '@/hooks/queries/use-playlist-media-search-query';

import { BoardPictureSongChoice } from './board-picture-song-choice';

vi.mock('@/hooks/queries/use-playlist-media-search-query', () => ({
  usePlaylistMediaSearchQuery: vi.fn(),
}));
vi.mock('@/hooks/use-debounce', () => ({ useDebounce: (value: string) => value }));

const answer = (over: { data?: unknown; isPending?: boolean; error?: Error }): void => {
  vi.mocked(usePlaylistMediaSearchQuery).mockReturnValue({
    data: undefined,
    isPending: false,
    error: null,
    ...over,
  } as never);
};

describe('BoardPictureSongChoice', () => {
  it.each([
    ['is on its way', { isPending: true }, 'Searching…'],
    [
      'failed',
      { error: new Error('down') },
      'The songs could not be searched. Change what you typed to try again.',
    ],
    ['found nothing', { data: { groups: [] } }, 'No songs match “rust”.'],
  ])('says so when the search %s', async (_what, search, words) => {
    answer(search);
    render(<BoardPictureSongChoice song={null} onSongChange={vi.fn()} />);

    await userEvent.type(screen.getByRole('searchbox', { name: /Song/ }), 'rust');

    expect(screen.getByRole('status')).toHaveTextContent(words);
  });

  it('does not submit the form it is in when Enter is pressed in the search', async () => {
    answer({});
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <BoardPictureSongChoice song={null} onSongChange={vi.fn()} />
        <button type="submit">Insert</button>
      </form>
    );

    await userEvent.type(screen.getByRole('searchbox', { name: /Song/ }), 'rust{Enter}');

    expect(onSubmit).not.toHaveBeenCalled();
  });
});
