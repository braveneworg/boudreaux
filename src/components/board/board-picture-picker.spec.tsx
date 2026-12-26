/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fireEvent, render, screen } from '@testing-library/react';

import { fileOf } from '@/test-utils/board-composer-scene';

import { BoardPicturePicker } from './board-picture-picker';

const DISC = fileOf('disc.jpg', 'image/jpeg');

const renderPicker = (needsAgreement?: boolean) => {
  const onPick = vi.fn();
  render(<BoardPicturePicker needsAgreement={needsAgreement} onPick={onPick} />);

  return { onPick, target: screen.getByRole('button', { name: /Choose a picture/ }) };
};

describe('BoardPicturePicker', () => {
  it('shows it can be dropped on while a file is over it', () => {
    const { target } = renderPicker(false);

    fireEvent.dragOver(target);
    expect(target).toHaveClass('border-solid');

    fireEvent.dragLeave(target);
    expect(target).not.toHaveClass('border-solid');
  });

  it('takes nothing when what is dropped is no file', () => {
    const { target, onPick } = renderPicker(false);

    fireEvent.drop(target, { dataTransfer: { files: [] } });

    expect(onPick).not.toHaveBeenCalled();
  });

  it.each([
    ['the agreement is not accepted', true],
    ['it is not known whether it was', undefined],
  ])('takes no file while %s', (_when, needsAgreement) => {
    const { target, onPick } = renderPicker(needsAgreement);

    fireEvent.drop(target, { dataTransfer: { files: [DISC] } });

    expect(onPick).not.toHaveBeenCalled();
  });
});
