// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Editor } from '@tiptap/react';
import { StarterKit } from '@tiptap/starter-kit';

import {
  BoardPictureExtension,
  boardPictureCount,
  insertBoardPicture,
} from './board-picture-extension';

import type { BoardPictureNodeAttributes } from './board-picture-extension';

// What the editor sends for a picture, and where it puts one.

const ID = 'e'.repeat(24);
const PICTURE: BoardPictureNodeAttributes = {
  pictureId: ID,
  wrap: 'left',
  alt: 'A warped disc',
  songId: null,
  songTitle: null,
};

const editorWith = (content: string): Editor =>
  new Editor({ extensions: [StarterKit, BoardPictureExtension], content });

/** The blocks of the document, in order: a paragraph's words, or `[picture]`. */
const blocks = (editor: Editor): string[] =>
  (editor.getJSON().content ?? []).map(({ type, content }) =>
    type === 'boardPicture'
      ? '[picture]'
      : (content ?? []).map((part) => ('text' in part ? part.text : '')).join('')
  );

describe('the picture an editor holds', () => {
  it('is sent as a figure that names it, how the text goes, what it shows and plays', () => {
    const editor = editorWith('<p></p>');

    insertBoardPicture(editor, { ...PICTURE, songId: 's'.repeat(24), songTitle: 'Rust' });

    expect(editor.getHTML()).toContain(
      `<figure data-picture="${ID}" data-wrap="left" data-alt="A warped disc" data-song="${'s'.repeat(24)}" data-song-title="Rust"></figure>`
    );
  });

  it('comes back from the HTML it was kept as', () => {
    const editor = editorWith('<p></p>');
    insertBoardPicture(editor, PICTURE);

    expect(editorWith(editor.getHTML()).getHTML()).toBe(editor.getHTML());
  });

  it('counts as something written', () => {
    const editor = editorWith('<p></p>');

    insertBoardPicture(editor, PICTURE);

    expect(editor.isEmpty).toBe(false);
    expect(boardPictureCount(editor)).toBe(1);
  });
});

describe('where a picture goes', () => {
  it('is in front of the paragraph being written, whose text then runs round it', () => {
    const editor = editorWith('<p>First.</p><p>Second.</p>');
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);

    insertBoardPicture(editor, PICTURE);
    editor.commands.insertContent(' More.');

    expect(blocks(editor)).toEqual(['First.', '[picture]', 'Second. More.']);
  });

  it('is under that paragraph when it has a line of its own, and writing goes on under it', () => {
    const editor = editorWith('<p>First.</p>');
    editor.commands.setTextSelection(3);

    insertBoardPicture(editor, { ...PICTURE, wrap: 'none' });
    editor.commands.insertContent('More.');

    expect(blocks(editor).slice(0, 3)).toEqual(['First.', '[picture]', 'More.']);
  });

  it('is beside another picture that is picked', () => {
    const editor = editorWith('<p></p>');
    insertBoardPicture(editor, PICTURE);
    editor.commands.setNodeSelection(0);

    insertBoardPicture(editor, PICTURE);

    expect(boardPictureCount(editor)).toBe(2);
  });
});
