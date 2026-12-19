/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';

import type { BoardAttachmentView } from '@/lib/types/domain/board-attachment';

import { BoardAttachmentPlayer } from './board-attachment-player';

const audio: BoardAttachmentView = {
  id: 'a1',
  kind: 'AUDIO',
  url: 'https://cdn.example/media/submissions/u1/a1/copy.mp3',
  posterUrl: null,
  durationSeconds: 61,
};
const video: BoardAttachmentView = {
  id: 'a2',
  kind: 'VIDEO',
  url: '/api/board/attachments/a2/file?part=copy',
  posterUrl: '/api/board/attachments/a2/file?part=poster',
  durationSeconds: 12,
};

describe('BoardAttachmentPlayer', () => {
  it('plays audio with the browser’s own controls, loading nothing until asked', () => {
    render(<BoardAttachmentPlayer attachment={audio} author="ann" />);

    const player = screen.getByLabelText('Audio from ann');
    expect(player.tagName).toBe('AUDIO');
    expect([
      player.getAttribute('src'),
      player.getAttribute('preload'),
      player.hasAttribute('controls'),
    ]).toEqual([audio.url, 'none', true]);
  });

  it('shows a video behind its poster, with a button that plays it', () => {
    render(<BoardAttachmentPlayer attachment={video} author="ann" />);

    expect(screen.getByRole('button', { name: 'Play Video from ann' })).toBeEnabled();
    expect(screen.getByRole('img', { name: 'Video from ann' })).toHaveAttribute(
      'src',
      video.posterUrl
    );
  });

  it('names a member whose account has no username any more', () => {
    render(<BoardAttachmentPlayer attachment={audio} author={null} />);

    expect(screen.getByLabelText('Audio from a member')).toBeInTheDocument();
  });
});
