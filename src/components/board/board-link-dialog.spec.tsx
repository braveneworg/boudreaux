/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { BoardLinkDialog } from './board-link-dialog';

const onOpenChange = vi.fn();
const onApply = vi.fn();

const LINK_ERROR = 'Enter a full address that starts with https://';

const renderDialog = () =>
  render(<BoardLinkDialog writing="message" open onOpenChange={onOpenChange} onApply={onApply} />);

beforeEach(() => {
  onOpenChange.mockReset();
  onApply.mockReset();
});

describe('BoardLinkDialog', () => {
  it('says up front that a message with a link waits for a moderator', () => {
    renderDialog();

    expect(screen.getByRole('dialog', { name: 'Add a link' })).toHaveTextContent(
      'A message with a link waits for a moderator before anyone else can see it.'
    );
  });

  it('hands back a full https address, without the space around it, and closes', async () => {
    renderDialog();

    await userEvent.type(screen.getByLabelText('Link address'), ' https://example.com/zine ');
    await userEvent.click(screen.getByRole('button', { name: 'Add link' }));

    expect(onApply.mock.calls).toEqual([['https://example.com/zine']]);
    expect(onOpenChange.mock.calls).toEqual([[false]]);
  });

  it('takes Enter in the field for the button', async () => {
    renderDialog();

    await userEvent.type(screen.getByLabelText('Link address'), 'https://example.com{Enter}');

    expect(onApply.mock.calls).toEqual([['https://example.com']]);
  });

  it.each([
    ['an http address', 'http://example.com'],
    ['nothing', ''],
  ])('refuses %s, says what to enter, and stays open', async (_name, typed) => {
    renderDialog();
    const field = screen.getByLabelText('Link address');

    await userEvent.type(field, `${typed}{Enter}`);

    const reason = await screen.findByRole('alert');
    expect(reason).toHaveTextContent(LINK_ERROR);
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field.getAttribute('aria-describedby')?.split(' ')).toContain(reason.id);
    expect(onApply).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('closes on Cancel and hands nothing back', async () => {
    renderDialog();

    await userEvent.type(screen.getByLabelText('Link address'), 'https://example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onApply).not.toHaveBeenCalled();
    expect(onOpenChange.mock.calls).toEqual([[false]]);
  });
});
