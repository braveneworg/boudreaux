/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardBodyLinks, boardBodyText, withoutMentions } from './board-body-text';

describe('boardBodyText', () => {
  it('reads the body as one line of text', () => {
    expect(boardBodyText('<p>Rain &amp; <strong>shine</strong></p><p>again<br />here</p>')).toBe(
      'Rain & shine again here'
    );
  });

  it('keeps a word whole across a bold or italic boundary', () => {
    expect(boardBodyText('<p>re<strong>cord</strong>ed <em>li</em>ve</p>')).toBe('recorded live');
  });

  it('reads an encoded character as the character it stands for', () => {
    expect(boardBodyText('<p>a &amp; b &lt; c</p>')).toBe('a & b < c');
  });

  it('is empty for markup with no text', () => {
    expect(boardBodyText('<p></p><p><br /></p>')).toBe('');
  });
});

describe('withoutMentions', () => {
  it('takes out a mention of a member, and leaves other bold words', () => {
    expect(
      withoutMentions('<p>ask <strong data-mention="bo">@Bo</strong> <strong>now</strong></p>')
    ).toBe('<p>ask   <strong>now</strong></p>');
  });
});

describe('boardBodyLinks', () => {
  it('reads each address as a person would, or as it is when it cannot be decoded', () => {
    expect(
      boardBodyLinks(
        '<p><a href="https://a.example/x%20y?b=1&amp;c=2">a</a> <a href="https://b.example/%E0">b</a></p>'
      )
    ).toEqual(['https://a.example/x y?b=1&c=2', 'https://b.example/%E0']);
  });

  it('is empty for a body with no link', () => {
    expect(boardBodyLinks('<p>none</p>')).toEqual([]);
  });
});
