/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, renderHook } from '@testing-library/react';

import { useBoardSend } from './use-board-send';

import type { Editor } from '@tiptap/react';

// Only what the hook reads of an editor: whether it holds anything, what it
// holds, and the commands the hook gives it.
const editorWith = (over: { isEmpty?: boolean } = {}) => {
  const fake = {
    isEmpty: false,
    isDestroyed: false,
    getHTML: vi.fn(() => '<p>hi</p>'),
    setEditable: vi.fn(),
    commands: { clearContent: vi.fn(), focus: vi.fn() },
    ...over,
  };

  return { fake, editor: fake as unknown as Editor };
};

/** An `onSend` that answers when the test says so. */
const heldSend = () => {
  const answer: { with: (refused: string | null) => void } = { with: () => undefined };
  const onSend = vi.fn(
    () =>
      new Promise<string | null>((resolve) => {
        answer.with = resolve;
      })
  );

  return { onSend, answer };
};

describe('useBoardSend', () => {
  it('sends nothing before the editor is ready', async () => {
    const onSend = vi.fn();
    const { result } = renderHook(() => useBoardSend(null, onSend));

    await act(() => result.current.send());

    expect(onSend).not.toHaveBeenCalled();
  });

  it('sends nothing while the editor is empty', async () => {
    const onSend = vi.fn();
    const { editor } = editorWith({ isEmpty: true });
    const { result } = renderHook(() => useBoardSend(editor, onSend));

    await act(() => result.current.send());

    expect(onSend).not.toHaveBeenCalled();
  });

  it('holds the editor read-only while the body is on its way', async () => {
    const { onSend, answer } = heldSend();
    const { fake, editor } = editorWith();
    const { result } = renderHook(() => useBoardSend(editor, onSend));

    act(() => void result.current.send());

    expect(result.current.sending).toBe(true);
    expect(onSend.mock.calls).toEqual([['<p>hi</p>']]);
    expect(fake.setEditable.mock.calls).toEqual([[false]]);
    await act(async () => answer.with(null));
  });

  it('empties the editor once the body is posted, and puts the caret back in it', async () => {
    const { fake, editor } = editorWith();
    const { result } = renderHook(() => useBoardSend(editor, vi.fn().mockResolvedValue(null)));

    await act(() => result.current.send());

    expect(result.current).toMatchObject({ sending: false, refusal: null });
    expect(fake.setEditable.mock.calls).toEqual([[false], [true]]);
    expect(fake.commands.clearContent.mock.calls).toEqual([[true]]);
    expect(fake.commands.focus).toHaveBeenCalledTimes(1);
  });

  it('leaves what was written, and says why, when the body is refused', async () => {
    const { fake, editor } = editorWith();
    const onSend = vi.fn().mockResolvedValue('You are posting very fast.');
    const { result } = renderHook(() => useBoardSend(editor, onSend));

    await act(() => result.current.send());

    expect(result.current).toMatchObject({ sending: false, refusal: 'You are posting very fast.' });
    expect(fake.commands.clearContent).not.toHaveBeenCalled();
    expect(fake.setEditable.mock.calls).toEqual([[false], [true]]);
    expect(fake.commands.focus).toHaveBeenCalledTimes(1);
  });

  it('does not send a second time while the first is on its way', async () => {
    const { onSend, answer } = heldSend();
    const { editor } = editorWith();
    const { result } = renderHook(() => useBoardSend(editor, onSend));
    act(() => void result.current.send());

    await act(() => result.current.send());

    expect(onSend).toHaveBeenCalledTimes(1);
    await act(async () => answer.with(null));
  });

  it('leaves an editor alone that went away while the body was on its way', async () => {
    const { onSend, answer } = heldSend();
    const { fake, editor } = editorWith();
    const { result } = renderHook(() => useBoardSend(editor, onSend));
    act(() => void result.current.send());

    fake.isDestroyed = true;
    await act(async () => answer.with(null));

    expect(fake.setEditable.mock.calls).toEqual([[false]]);
    expect(fake.commands.clearContent).not.toHaveBeenCalled();
    expect(fake.commands.focus).not.toHaveBeenCalled();
  });
});
