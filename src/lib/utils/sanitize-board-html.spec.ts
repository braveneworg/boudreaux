/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  boardBodyHasLink,
  boardBodyText,
  boardMentionCandidates,
  sanitizeBoardBody,
} from './sanitize-board-html';

vi.mock('server-only', () => ({}));

const HARDENED = 'rel="noopener noreferrer nofollow" target="_blank"';
const NOBODY: ReadonlySet<string> = new Set();
const known = (...usernames: string[]): ReadonlySet<string> => new Set(usernames);

describe('sanitizeBoardBody', () => {
  it('keeps paragraphs, line breaks, bold and italic', () => {
    expect(
      sanitizeBoardBody('<p>Found it at a <strong>merch</strong><br /><em>table</em></p>', NOBODY)
    ).toBe('<p>Found it at a <strong>merch</strong><br /><em>table</em></p>');
  });

  it('rewrites presentational bold and italic as strong and em', () => {
    expect(sanitizeBoardBody('<p><b>loud</b> and <i>quiet</i></p>', NOBODY)).toBe(
      '<p><strong>loud</strong> and <em>quiet</em></p>'
    );
  });

  it.each([
    ['a heading', '<h2>Big</h2><p>text</p>', 'Big<p>text</p>'],
    ['an image', '<p>before<img src="https://example.com/x.png" />after</p>', '<p>beforeafter</p>'],
    ['a list', '<ul><li>one</li></ul>', 'one'],
    ['a span with a style', '<p><span style="color:red">red</span></p>', '<p>red</p>'],
  ])('removes %s and keeps its text', (_name, input, expected) => {
    expect(sanitizeBoardBody(input, NOBODY)).toBe(expected);
  });

  it('discards a script with its contents', () => {
    expect(sanitizeBoardBody('<p>hi</p><script>alert(1)</script>', NOBODY)).toBe('<p>hi</p>');
  });

  it('drops the empty paragraphs an editor leaves at either end', () => {
    expect(sanitizeBoardBody('<p></p><p>hi</p><p></p><p> </p>', NOBODY)).toBe('<p>hi</p>');
  });

  it('drops paragraphs that hold only line breaks, at either end', () => {
    expect(sanitizeBoardBody('<p><br></p>\n<p>hi</p>\n<p><br> <br></p>', NOBODY)).toBe('<p>hi</p>');
  });

  it('keeps an empty paragraph between two written ones', () => {
    expect(sanitizeBoardBody('<p></p><p>one</p><p></p><p>two</p><p></p>', NOBODY)).toBe(
      '<p>one</p><p></p><p>two</p>'
    );
  });

  it('answers nothing for a body of nothing but empty paragraphs', () => {
    expect(sanitizeBoardBody('<p></p><p> </p><p><br></p>', NOBODY)).toBe('');
  });

  it('trims thousands of empty paragraphs around a message', () => {
    const padding = '<p></p>'.repeat(5_000);

    expect(sanitizeBoardBody(`${padding}<p>hi</p>${padding}`, NOBODY)).toBe('<p>hi</p>');
  });

  describe('links', () => {
    it('keeps an https link, opening in a new tab and hardened', () => {
      expect(sanitizeBoardBody('<p><a href="https://example.com/a?b=1">here</a></p>', NOBODY)).toBe(
        `<p><a href="https://example.com/a?b=1" ${HARDENED}>here</a></p>`
      );
    });

    it('takes none of a link’s own attributes', () => {
      expect(
        sanitizeBoardBody(
          '<p><a href="https://example.com" target="_self" rel="opener" onclick="x()" class="y">here</a></p>',
          NOBODY
        )
      ).toBe(`<p><a href="https://example.com" ${HARDENED}>here</a></p>`);
    });

    it.each([
      ['a plain http link', 'http://example.com'],
      ['a script link', 'javascript:alert(1)'],
      ['a protocol-relative link', '//example.com'],
      ['a relative link', '/profile'],
      ['a mail link', 'mailto:a@example.com'],
    ])('unwraps %s to its text', (_name, href) => {
      expect(sanitizeBoardBody(`<p><a href="${href}">here</a></p>`, NOBODY)).toBe('<p>here</p>');
    });
  });

  describe('mentions', () => {
    it('sets a known username in bold', () => {
      expect(sanitizeBoardBody('<p>@dustjacket same here</p>', known('dustjacket'))).toBe(
        '<p><strong data-mention="dustjacket">@dustjacket</strong> same here</p>'
      );
    });

    it('matches whatever the case and keeps the name as typed', () => {
      expect(sanitizeBoardBody('<p>hey @DustJacket</p>', known('dustjacket'))).toBe(
        '<p>hey <strong data-mention="dustjacket">@DustJacket</strong></p>'
      );
    });

    it('leaves a name nobody has as plain text', () => {
      expect(sanitizeBoardBody('<p>@nobody hello</p>', known('dustjacket'))).toBe(
        '<p>@nobody hello</p>'
      );
    });

    it('leaves the punctuation after a name outside the bold', () => {
      expect(sanitizeBoardBody('<p>thanks @b-side-, really.</p>', known('b-side'))).toBe(
        '<p>thanks <strong data-mention="b-side">@b-side</strong>-, really.</p>'
      );
    });

    it('does not read an email address as a mention', () => {
      expect(sanitizeBoardBody('<p>write to me@dustjacket</p>', known('dustjacket'))).toBe(
        '<p>write to me@dustjacket</p>'
      );
    });

    it('does not mark a name inside a link’s text', () => {
      expect(
        sanitizeBoardBody(
          '<p><a href="https://example.com">@dustjacket</a></p>',
          known('dustjacket')
        )
      ).toBe(`<p><a href="https://example.com" ${HARDENED}>@dustjacket</a></p>`);
    });

    it('drops a mention attribute the sender wrote themselves', () => {
      expect(sanitizeBoardBody('<p><strong data-mention="admin">@admin</strong></p>', NOBODY)).toBe(
        '<p><strong>@admin</strong></p>'
      );
    });

    it('marks every mention in one message', () => {
      expect(sanitizeBoardBody('<p>@aa and @bb</p>', known('aa', 'bb'))).toBe(
        '<p><strong data-mention="aa">@aa</strong> and <strong data-mention="bb">@bb</strong></p>'
      );
    });
  });
});

describe('boardMentionCandidates', () => {
  it('lists each name once, in lower case', () => {
    expect(boardMentionCandidates('<p>@Aa hi @aa and <em>@bb</em></p>')).toEqual(['aa', 'bb']);
  });

  it('also offers a name without its trailing hyphens and underscores', () => {
    expect(boardMentionCandidates('<p>@b-side-_ ok</p>')).toEqual(['b-side-_', 'b-side']);
  });

  it('lists nothing for a message with no mention', () => {
    expect(boardMentionCandidates('<p>me@example.com</p>')).toEqual([]);
  });
});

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

describe('boardBodyHasLink', () => {
  it('finds a link the sanitizer kept', () => {
    expect(boardBodyHasLink(`<p><a href="https://example.com" ${HARDENED}>here</a></p>`)).toBe(
      true
    );
  });

  it.each([
    ['an https address', '<p>see https://example.com</p>'],
    ['an http address', '<p>see HTTP://example.com</p>'],
    ['a www address', '<p>see www.example.com</p>'],
  ])('finds %s typed as text', (_name, html) => {
    expect(boardBodyHasLink(html)).toBe(true);
  });

  it.each([
    ['plain text', '<p>Three copies left at the merch table.</p>'],
    ['a word that only starts like one', '<p>wwwhat a show</p>'],
    ['a mention', '<p><strong data-mention="aa">@aa</strong> hi</p>'],
  ])('finds none in %s', (_name, html) => {
    expect(boardBodyHasLink(html)).toBe(false);
  });
});
