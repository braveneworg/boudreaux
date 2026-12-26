/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  COVER_ART_URL_MAX,
  coverArtUrl,
  editedCoverArtUrl,
  editedOptionalCoverArtUrl,
  isInlineCover,
  optionalCoverArtUrl,
} from './cover-art-schema';

import type { ZodType } from 'zod';

const HTTPS_COVER = 'https://cdn.example.com/media/releases/1/cover.webp';
const INLINE_COVER = 'data:image/png;base64,iVBORw0KGgo=';

const messagesOf = (rule: ZodType, value: unknown): string[] => {
  const parsed = rule.safeParse(value);
  return parsed.success ? [] : parsed.error.issues.map(({ message }) => message);
};

const NOT_HTTP = 'Cover art must be an HTTP(S) URL';
const REQUIRED = 'Cover art URL is required';
const TOO_LONG = 'Cover art URL must be at most 2048 characters';

describe('coverArtUrl', () => {
  it.each([HTTPS_COVER, 'http://cdn.example.com/c.jpg'])('accepts %s', (url) => {
    expect(coverArtUrl.safeParse(url)).toEqual({ success: true, data: url });
  });

  it('trims the space around a URL', () => {
    expect(coverArtUrl.safeParse(` ${HTTPS_COVER} `)).toEqual({ success: true, data: HTTPS_COVER });
  });

  it.each([
    ['a base64 image', INLINE_COVER],
    ['a JPEG in another casing', 'DATA:image/jpeg;base64,/9j/4AAQ'],
    ['an SVG', 'data:image/svg+xml,%3Csvg%3E%3C/svg%3E'],
    ['a data: URL that is not an image', 'data:text/html,<script>alert(1)</script>'],
    ['a data: URL after a space', ` ${INLINE_COVER}`],
    ['a blob: URL', 'blob:https://example.com/3f2a'],
    ['a javascript: URL', 'javascript:alert(1)'],
    ['a file: URL', 'file:///etc/passwd'],
    ['a path', '/media/releases/1/cover.jpg'],
    ['a URL with no host', 'https://'],
    ['plain text', 'not-a-url'],
  ])('refuses %s', (_name, value) => {
    expect(messagesOf(coverArtUrl, value)).toEqual([NOT_HTTP]);
  });

  it.each([
    ['an empty cover', ''],
    ['a blank cover', '   '],
    ['a missing cover', undefined],
    ['a null cover', null],
    ['a cover that is not a string', 42],
  ])('asks for %s', (_name, value) => {
    expect(messagesOf(coverArtUrl, value)).toEqual([REQUIRED]);
  });

  it('accepts a URL of exactly the longest length', () => {
    const url = `https://cdn.example.com/${'a'.repeat(COVER_ART_URL_MAX - 24)}`;

    expect(url).toHaveLength(COVER_ART_URL_MAX);
    expect(coverArtUrl.safeParse(url).success).toBe(true);
  });

  it.each([
    ['an HTTPS URL one character too long', `https://cdn.example.com/${'a'.repeat(2025)}`],
    ['a 5 MB base64 image', `data:image/png;base64,${'A'.repeat(5 * 1024 * 1024)}`],
  ])('refuses %s as too long', (_name, value) => {
    expect(messagesOf(coverArtUrl, value)).toEqual([TOO_LONG]);
  });
});

describe('optionalCoverArtUrl', () => {
  it.each([undefined, '', HTTPS_COVER])('accepts %s', (value) => {
    expect(optionalCoverArtUrl.safeParse(value)).toEqual({ success: true, data: value });
  });

  it.each([
    ['an inline cover', INLINE_COVER, NOT_HTTP],
    ['a javascript: URL', 'javascript:alert(1)', NOT_HTTP],
    ['a URL too long', `https://cdn.example.com/${'a'.repeat(2025)}`, TOO_LONG],
  ])('refuses %s', (_name, value, message) => {
    expect(messagesOf(optionalCoverArtUrl, value)).toEqual([message]);
  });
});

describe('the rules of a form that edits a stored row', () => {
  it.each([
    ['a required cover', editedCoverArtUrl],
    ['an optional cover', editedOptionalCoverArtUrl],
  ])('let an inline cover through for %s, whatever its length', (_name, rule) => {
    const inline = `data:image/png;base64,${'A'.repeat(3000)}`;

    expect(rule.safeParse(inline)).toEqual({ success: true, data: inline });
  });

  it.each([
    ['a required cover', editedCoverArtUrl],
    ['an optional cover', editedOptionalCoverArtUrl],
  ])('refuse any other scheme for %s', (_name, rule) => {
    expect(messagesOf(rule, 'javascript:alert(1)')).toEqual([NOT_HTTP]);
  });

  it('ask for a required cover and not for an optional one', () => {
    expect([messagesOf(editedCoverArtUrl, ''), messagesOf(editedOptionalCoverArtUrl, '')]).toEqual([
      [REQUIRED],
      [],
    ]);
  });
});

describe('isInlineCover', () => {
  it.each([INLINE_COVER, 'DATA:image/jpeg;base64,/9j/4AAQ', ` ${INLINE_COVER}`])(
    'knows %s',
    (cover) => {
      expect(isInlineCover(cover)).toBe(true);
    }
  );

  it.each([HTTPS_COVER, 'https://example.com/data:image', '', null, undefined, 42])(
    'does not take %s for one',
    (cover) => {
      expect(isInlineCover(cover)).toBe(false);
    }
  );
});
