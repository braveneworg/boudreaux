/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardSnippetOf } from './board-snippet';

const LONG_LEAD = 'word '.repeat(30);
const LONG_TAIL = ' tail'.repeat(60);

describe('boardSnippetOf', () => {
  it('cuts the words around the first place the term appears, whatever the case', () => {
    expect(boardSnippetOf('I traded a Flexi disc for a flexi zine.', 'FLEXI')).toEqual({
      before: 'I traded a ',
      match: 'Flexi',
      after: ' disc for a flexi zine.',
    });
  });

  it('starts a little before a term that is deep in the message, at a word', () => {
    const { before, match } = boardSnippetOf(`${LONG_LEAD}the flexi`, 'flexi');

    expect(before).toBe('…word word word word word the ');
    expect(match).toBe('flexi');
  });

  it('ends a little after the term, and says there is more', () => {
    const { after } = boardSnippetOf(`flexi${LONG_TAIL}`, 'flexi');

    expect(after).toHaveLength(121);
    expect(after.endsWith('…')).toBe(true);
  });

  it('marks nothing for a member’s name: those messages are found by their author', () => {
    expect(boardSnippetOf('Ask ann about tapes', '@Ann')).toEqual({
      before: 'Ask ann about tapes',
      match: '',
      after: '',
    });
  });

  it('looks for the term as it was typed, as the search does', () => {
    expect(boardSnippetOf('All the punk zines', '#punk').match).toBe('');
    expect(boardSnippetOf('Filed under #Punk', '#punk').match).toBe('#Punk');
  });

  it('shows the start of a message that does not say the term', () => {
    expect(boardSnippetOf('Found by its topic.', 'flexi')).toEqual({
      before: 'Found by its topic.',
      match: '',
      after: '',
    });
  });

  it('cuts the start of a long message that does not say the term', () => {
    const { before, match } = boardSnippetOf(LONG_LEAD.repeat(3), 'flexi');

    expect(before).toHaveLength(151);
    expect(before.endsWith('…')).toBe(true);
    expect(match).toBe('');
  });

  it('reads line breaks and runs of spaces as one space', () => {
    expect(boardSnippetOf('First line\n\nsecond   flexi', 'flexi').before).toBe(
      'First line second '
    );
  });

  it('marks the term after a letter that grows when lowercased', () => {
    expect(boardSnippetOf('İİİ flexi disc', 'flexi')).toEqual({
      before: 'İİİ ',
      match: 'flexi',
      after: ' disc',
    });
  });

  it('reads a term of pattern syntax as text', () => {
    expect(boardSnippetOf('A (flexi) disc', '(flexi)').match).toBe('(flexi)');
  });

  it('shows the start for a term with no text', () => {
    expect(boardSnippetOf('Any words', ' @ ')).toEqual({
      before: 'Any words',
      match: '',
      after: '',
    });
  });
});
