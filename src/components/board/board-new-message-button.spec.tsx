/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { BoardNewMessageButton } from './board-new-message-button';

describe('BoardNewMessageButton', () => {
  it.each([
    ['its author', 'ann', 'New message from ann'],
    ['a member with no username', null, 'New message from a member'],
  ])('says a message arrived from %s, and goes to it', async (_whose, username, words) => {
    const onPress = vi.fn();
    render(<BoardNewMessageButton username={username} onPress={onPress} />);

    await userEvent.click(screen.getByRole('button', { name: words }));

    expect(screen.getByRole('status')).toHaveTextContent(words);
    expect(onPress).toHaveBeenCalledOnce();
  });
});
