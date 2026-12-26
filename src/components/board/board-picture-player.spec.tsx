/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { BoardPicturePlayer } from './board-picture-player';

// Playing, pausing and moving along are in `board-picture.spec.tsx`.

const SONG = { id: 's1', title: 'Rust', artistName: 'Ceschi', url: 'https://cdn.example/rust.mp3' };

const audio = (): HTMLAudioElement => {
  const element = document.querySelector('audio');
  if (element === null) {
    throw new Error('No song on the page');
  }

  return element;
};

const slider = (): HTMLElement => screen.getByRole('slider', { name: 'Position in Rust' });

const reportLength = (duration: number): void => {
  Object.defineProperty(audio(), 'duration', { configurable: true, value: duration });
  fireEvent.durationChange(audio());
};

describe('BoardPicturePlayer', () => {
  it('names a song with no artist by its title alone', () => {
    render(<BoardPicturePlayer song={{ ...SONG, artistName: null }} />);

    expect(screen.getByRole('button', { name: 'Play Rust' })).toBeInTheDocument();
  });

  it('cannot be moved along until it is known how long the song is', () => {
    render(<BoardPicturePlayer song={SONG} />);

    reportLength(Number.POSITIVE_INFINITY);
    expect(slider()).toBeDisabled();

    reportLength(200);
    expect(slider()).toBeEnabled();
  });

  it('goes back to the start once the song has ended', () => {
    render(<BoardPicturePlayer song={SONG} />);
    reportLength(200);
    audio().currentTime = 199;
    fireEvent.timeUpdate(audio());

    fireEvent.ended(audio());

    expect(slider()).toHaveAttribute('aria-valuetext', '0:00 of 3:20');
  });

  it('does not take a pause before it began for a failure', async () => {
    render(<BoardPicturePlayer song={SONG} />);
    audio().play = vi.fn(async () => {
      throw new DOMException('Paused', 'AbortError');
    });

    await userEvent.click(screen.getByRole('button', { name: 'Play Rust by Ceschi' }));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
