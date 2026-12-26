/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { BoardPictureView } from '@/lib/types/domain/board-picture';

import { BoardBody } from './board-body';
import { boardPictureFixture } from './board-fixtures';

// How a reader sees the pictures in a message, through the body that holds them.

const SONG = {
  id: 's1',
  title: 'Rust',
  artistName: 'Ceschi',
  url: 'https://cdn.example/rust.mp3',
};

const figure = (id: string, wrap = 'left'): string =>
  `<figure data-picture="${id}" data-wrap="${wrap}"></figure>`;

const renderPicture = (over: Partial<BoardPictureView> = {}, wrap = 'left') => {
  const picture = boardPictureFixture(over);

  return render(
    <BoardBody html={`${figure(picture.id, wrap)}<p>Look at this.</p>`} pictures={[picture]} />
  );
};

const audio = (): HTMLAudioElement => {
  const element = document.querySelector('audio');
  if (element === null) {
    throw new Error('No song on the page');
  }

  return element;
};

/** The browser's player, which no test environment has. */
const stubPlayback = (element: HTMLAudioElement, play = async (): Promise<void> => undefined) => {
  let paused = true;
  Object.defineProperty(element, 'paused', { configurable: true, get: () => paused });
  element.play = vi.fn(async () => {
    await play();
    paused = false;
    fireEvent.play(element);
  });
  element.pause = vi.fn(() => {
    paused = true;
    fireEvent.pause(element);
  });
};

describe('a picture in a message', () => {
  it('is shown where the message has it, with what it shows', () => {
    renderPicture();

    const image = screen.getByRole('img', { name: 'A warped flexi disc' });
    expect(image.compareDocumentPosition(screen.getByText('Look at this.'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
  });

  it.each([
    ['left', '@md:float-left'],
    ['right', '@md:float-right'],
  ])('has the text run round it when it sits at the %s', (wrap, float) => {
    renderPicture({}, wrap);

    expect(screen.getByRole('figure')).toHaveClass(float);
  });

  it.each(['none', 'sideways'])('has a line of its own for %s', (wrap) => {
    renderPicture({}, wrap);

    expect(screen.getByRole('figure').className).not.toContain('float');
  });

  it('is given its size up front, no taller than fits, so nothing moves when it loads', () => {
    renderPicture({ width: 1200, height: 1600 }, 'left');

    const image = screen.getByRole('img');
    expect(image).toHaveAttribute('width', '240');
    expect(image).toHaveAttribute('height', '320');
  });

  it('is said to be gone when it has been deleted', () => {
    render(<BoardBody html={`${figure('f'.repeat(24))}<p>Look.</p>`} />);

    expect(screen.getByText('This picture is no longer here.')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('has no player without a song', () => {
    renderPicture();

    expect(document.querySelector('audio')).toBeNull();
  });
});

describe('the song under a picture', () => {
  it('is not loaded until it is played', () => {
    renderPicture({ song: SONG });

    expect(audio()).toHaveAttribute('preload', 'none');
  });

  it('plays, and pauses', async () => {
    renderPicture({ song: SONG });
    stubPlayback(audio());

    await userEvent.click(screen.getByRole('button', { name: 'Play Rust by Ceschi' }));
    await userEvent.click(screen.getByRole('button', { name: 'Pause Rust by Ceschi' }));

    expect(audio().pause).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Play Rust by Ceschi' })).toBeInTheDocument();
  });

  it('pauses when another starts', async () => {
    const other = boardPictureFixture({ id: 'd'.repeat(24), song: { ...SONG, title: 'Moss' } });
    const first = boardPictureFixture({ song: SONG });
    render(<BoardBody html={figure(first.id) + figure(other.id)} pictures={[first, other]} />);
    const players = [...document.querySelectorAll('audio')];
    players.forEach((player) => stubPlayback(player));

    await userEvent.click(screen.getByRole('button', { name: 'Play Rust by Ceschi' }));
    await userEvent.click(screen.getByRole('button', { name: 'Play Moss by Ceschi' }));

    expect(players[0]?.pause).toHaveBeenCalledOnce();
  });

  it('says where it has got to, and can be moved along', () => {
    renderPicture({ song: SONG });
    const element = audio();
    Object.defineProperty(element, 'duration', { value: 200 });
    act(() => {
      fireEvent.durationChange(element);
      element.currentTime = 65;
      fireEvent.timeUpdate(element);
    });

    const position = screen.getByRole('slider', { name: 'Position in Rust' });
    expect(position).toHaveAttribute('aria-valuetext', '1:05 of 3:20');

    fireEvent.change(position, { target: { value: '120' } });

    expect(element.currentTime).toBe(120);
  });

  it('says when it did not play', async () => {
    renderPicture({ song: SONG });
    stubPlayback(audio(), async () => {
      throw new Error('gone');
    });

    await userEvent.click(screen.getByRole('button', { name: /^Play Rust/ }));

    expect(screen.getByRole('alert')).toHaveTextContent('This song did not play.');
  });
});
