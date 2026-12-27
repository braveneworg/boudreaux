/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardBodyPictures } from './board-body-pictures';
import { boardBodyText } from './board-body-text';
import { boardBodyHasLink, sanitizeBoardBody } from './sanitize-board-html';

vi.mock('server-only', () => ({}));

const NOBODY: ReadonlySet<string> = new Set();
const ONE = 'a'.repeat(24);
const TWO = 'b'.repeat(24);
const SONG = 'c'.repeat(24);

const figure = (id: string, wrap = 'left', more = ''): string =>
  `<figure data-picture="${id}" data-wrap="${wrap}"${more}></figure>`;

describe('sanitizeBoardBody, pictures', () => {
  it.each(['left', 'right', 'none'])('keeps a picture the text wraps %s of', (wrap) => {
    expect(sanitizeBoardBody(`<p>one</p>${figure(ONE, wrap)}<p>two</p>`, NOBODY)).toBe(
      `<p>one</p>${figure(ONE, wrap)}<p>two</p>`
    );
  });

  it('keeps a picture on its own line when it names no wrap the board has', () => {
    expect(sanitizeBoardBody(figure(ONE, 'over'), NOBODY)).toBe(figure(ONE, 'none'));
  });

  it('keeps nothing of a picture but its id and its wrap', () => {
    const typed = figure(
      ONE,
      'left',
      ` data-alt="A van" data-song="${SONG}" style="position:fixed" class="x" onclick="x()"`
    );

    expect(sanitizeBoardBody(typed, NOBODY)).toBe(figure(ONE));
  });

  it.each([
    ['no id', '<figure>words</figure>'],
    ['an id no picture can have', '<figure data-picture="javascript:x">words</figure>'],
  ])('unwraps a figure with %s to its text', (_what, typed) => {
    expect(sanitizeBoardBody(typed, NOBODY)).toBe('words');
  });

  it('never lets a picture hide what is written inside it', () => {
    const typed = `<figure data-picture="${ONE}" data-wrap="left"><a href="https://example.com">buy</a></figure>`;
    const stored = sanitizeBoardBody(typed, NOBODY);

    expect(stored.startsWith(`${figure(ONE)}<a href="https://example.com"`)).toBe(true);
    expect(boardBodyHasLink(stored)).toBe(true);
  });

  it('sets a picture inside another beside it', () => {
    const typed = `<figure data-picture="${ONE}" data-wrap="left">x<figure data-picture="${TWO}" data-wrap="none"></figure></figure>`;

    expect(sanitizeBoardBody(typed, NOBODY)).toBe(`${figure(ONE)}x${figure(TWO, 'none')}`);
  });

  it('reads no text from a picture', () => {
    expect(boardBodyText(figure(ONE))).toBe('');
  });
});

describe('boardBodyPictures', () => {
  it('reads each picture with its description and its song', () => {
    const typed = `<p>hi</p>${figure(ONE, 'left', ` data-alt=" The van &amp; us " data-song="${SONG}"`)}${figure(TWO)}`;

    expect(boardBodyPictures(typed)).toEqual([
      { pictureId: ONE, alt: 'The van & us', songFileId: SONG },
      { pictureId: TWO, alt: '', songFileId: null },
    ]);
  });

  it('reads a picture set twice once', () => {
    expect(boardBodyPictures(`${figure(ONE)}${figure(ONE, 'right')}`)).toHaveLength(1);
  });

  it('reads no song from an id no song can have', () => {
    expect(boardBodyPictures(figure(ONE, 'left', ' data-song="1"'))).toEqual([
      { pictureId: ONE, alt: '', songFileId: null },
    ]);
  });

  it('stores a picture once, however often the body repeats it', () => {
    expect(sanitizeBoardBody(`${figure(ONE)}<p>hi</p>${figure(ONE, 'right')}`, NOBODY)).toBe(
      `${figure(ONE)}<p>hi</p>`
    );
  });

  it('answers none for a body with no pictures, or with a figure that names none', () => {
    expect(boardBodyPictures('<p>hi</p><figure>x</figure>')).toEqual([]);
  });

  it('cuts a description to the longest one kept', () => {
    const [picture] = boardBodyPictures(figure(ONE, 'left', ` data-alt="${'x'.repeat(900)}"`));

    expect(picture?.alt).toHaveLength(300);
  });
});
