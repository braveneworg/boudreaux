/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fireEvent, render, screen } from '@testing-library/react';

import { BoardPictureNodeView } from './board-picture-node-view';

import type { NodeViewProps } from '@tiptap/react';

const renderNode = (attrs: { alt?: string; songTitle?: string | null } = {}, isEditable = true) =>
  render(
    <BoardPictureNodeView
      {...({
        node: {
          attrs: { pictureId: 'e'.repeat(24), wrap: 'left', alt: '', songTitle: null, ...attrs },
        },
        selected: false,
        editor: { isEditable },
        updateAttributes: vi.fn(),
        deleteNode: vi.fn(),
      } as unknown as NodeViewProps)}
    />
  );

describe('a picture in the message being written', () => {
  it('says so when it did not load, and that it can still be sent', () => {
    renderNode({ alt: 'A warped disc' });

    fireEvent.error(screen.getByRole('img', { name: 'A warped disc' }));

    expect(screen.getByText(/^This picture did not load\. You can still send it/)).toBeVisible();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('names its buttons’ group by what it shows, or as a picture', () => {
    const { unmount } = renderNode({ alt: 'A warped disc' });
    expect(screen.getByRole('group', { name: 'Picture: A warped disc' })).toBeInTheDocument();
    unmount();

    renderNode();
    expect(screen.getByRole('group', { name: 'Picture' })).toBeInTheDocument();
  });

  it('shows its song', () => {
    renderNode({ songTitle: 'Rust' });

    expect(screen.getByText('Rust')).toBeInTheDocument();
  });

  it('has nothing to press while the message is being sent', () => {
    renderNode({}, false);

    expect(screen.queryByRole('group')).not.toBeInTheDocument();
  });
});
