/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import sanitizeHtml from 'sanitize-html';

import {
  BOARD_FIGURE_ATTRIBUTES,
  emptyFigures,
  storedFigureAttributes,
} from '@/lib/utils/board-body-pictures';
import { isHttpsUrl } from '@/lib/utils/is-https-url';

/**
 * The allowlist for a message board body (ADR-0032). The stored HTML is
 * always the output of {@link sanitizeBoardBody}: the editor's toolbar is a
 * convenience, never the control. A body holds paragraphs, line breaks, bold,
 * italic, https links, mentions and pictures by id (ADR-0039), and nothing
 * else.
 */

/**
 * A tag name on no allowlist. A link that may not stay a link, or a figure
 * that names no picture, is renamed to it, and the `discard` mode then drops the tag and keeps its text.
 */
const UNWRAPPED = 'board-unwrapped';

/**
 * A link survives only with an absolute https href, and then with exactly
 * three attributes: its href and the hardening pair, set here and never taken
 * from the input. Any other link is unwrapped to its text.
 */
const transformAnchor: sanitizeHtml.Transformer = (_tagName, { href = '' }) => {
  const kept = isHttpsUrl(href);
  const attribs: sanitizeHtml.Attributes = kept
    ? { href: href.trim(), rel: 'noopener noreferrer nofollow', target: '_blank' }
    : {};

  return { tagName: kept ? 'a' : UNWRAPPED, attribs };
};

/** A figure survives only when it names a picture; any other is unwrapped to its text. */
const transformFigure: sanitizeHtml.Transformer = (_tagName, attribs) => {
  const kept = storedFigureAttributes(attribs);

  return { tagName: kept === null ? UNWRAPPED : 'figure', attribs: kept ?? {} };
};

/**
 * An `@username` in text. The name has a username's own shape; the character
 * before it is the start of the text or anything but a word character, `@`
 * or `-`, so an email address is never read as a mention.
 */
const MENTION = /(^|[^\w@-])@([A-Za-z0-9_-]{2,100})/g;

/** The hyphens and underscores a sentence may leave after a name. */
const TRAILING_JOINERS = /[-_]+$/;

/** The longest known username `typed` starts with: itself, or itself without its trailing joiners. */
const knownNameIn = (typed: string, known: ReadonlySet<string>): string | null => {
  const trimmed = typed.replace(TRAILING_JOINERS, '');

  return [typed, trimmed].find((name) => known.has(name.toLowerCase())) ?? null;
};

/** Escaped text with each mention of a known username set in bold. */
const markMentions = (text: string, known: ReadonlySet<string>): string =>
  text.replace(MENTION, (whole, before: string, typed: string) => {
    const name = knownNameIn(typed, known);
    if (name === null) {
      return whole;
    }

    const rest = typed.slice(name.length);

    return `${before}<strong data-mention="${name.toLowerCase()}">@${name}</strong>${rest}`;
  });

const optionsFor = (known: ReadonlySet<string>): sanitizeHtml.IOptions => ({
  allowedTags: ['p', 'br', 'strong', 'em', 'a', 'figure'],
  allowedAttributes: { a: ['href', 'rel', 'target'], figure: BOARD_FIGURE_ATTRIBUTES },
  allowedSchemes: ['https'],
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  // The editor writes <strong>/<em>; pasted HTML may carry the presentational pair.
  transformTags: { b: 'strong', i: 'em', a: transformAnchor, figure: transformFigure },
  // Text arrives escaped and what is returned is written as is, so the marks
  // added here are the only attributes a <strong> can carry.
  textFilter: (text, tagName) => (tagName === 'a' ? text : markMentions(text, known)),
});

/** A paragraph with nothing in it but whitespace or line breaks, and the whitespace after it. */
const EMPTY_PARAGRAPH = /<p>(?:\s|<br \/>)*<\/p>\s*/g;

/**
 * Drops the empty paragraphs an editor leaves at either end of a body, and
 * keeps the ones between written paragraphs. It reads the body once: a run
 * of empty paragraphs is a series of matches that touch, the leading run
 * starts at the first character and the trailing run ends at the last.
 */
const trimEmptyParagraphs = (body: string): string => {
  let leadEnd = 0;
  let runStart = 0;
  let runEnd = 0;

  for (const { index, 0: paragraph } of body.matchAll(EMPTY_PARAGRAPH)) {
    if (index !== runEnd) {
      runStart = index;
    }

    runEnd = index + paragraph.length;
    if (runStart === 0) {
      leadEnd = runEnd;
    }
  }

  const tailStart = runEnd === body.length ? runStart : body.length;

  return body.slice(leadEnd, Math.max(leadEnd, tailStart));
};

/**
 * Sanitizes a message body and sets each mention of a known username in
 * bold. Every link that stays is an absolute https link carrying
 * `rel="noopener noreferrer nofollow"` and `target="_blank"`. Anything else
 * is removed and its text kept; a script goes with its contents.
 *
 * @param html - Untrusted HTML from the message editor.
 * @param knownUsernames - The usernames that exist, in lower case, among
 * {@link boardMentionCandidates}.
 * @returns The HTML to store.
 */
export const sanitizeBoardBody = (html: string, knownUsernames: ReadonlySet<string>): string =>
  trimEmptyParagraphs(emptyFigures(sanitizeHtml(html, optionsFor(knownUsernames))).trim()).trim();

const TEXT_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [],
  allowedAttributes: {},
  disallowedTagsMode: 'discard',
};

/** Where a line of text ends: a closed paragraph or heading, or a line break. */
const LINE_END = /<\/(?:p|h2|h3)>|<br\s*\/?>/gi;

/** Decode the entities sanitize-html writes into text and attribute values. */
const decodeEntities = (value: string): string =>
  value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');

/**
 * Message HTML as the text a reader sees, on one line: markup removed and
 * entities decoded. It is what the search reads and what the length limit
 * counts, so a tag name never matches and a word split by bold or italic
 * stays whole.
 */
export const boardBodyText = (html: string): string =>
  decodeEntities(sanitizeHtml(html.replace(LINE_END, ' '), TEXT_OPTIONS))
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Every username a body may be mentioning, in lower case and once each, in
 * the order typed. A name that ends in hyphens or underscores is offered
 * without them too, since a sentence may have put them there.
 */
export const boardMentionCandidates = (html: string): string[] => {
  const typed = [...boardBodyText(html).matchAll(MENTION)].map(([, , name = '']) =>
    name.toLowerCase()
  );

  return [...new Set(typed.flatMap((name) => [name, name.replace(TRAILING_JOINERS, '')]))].filter(
    (name) => name.length >= 2
  );
};

/** An address typed as text: a scheme, or the `www.` people write in its place. */
const TYPED_ADDRESS = /(?:\bhttps?:\/\/|\bwww\.)\S/i;

/**
 * Whether a sanitized body holds a link: one the sanitizer kept, or an
 * address typed as text. Either holds the message for a moderator.
 */
export const boardBodyHasLink = (bodyHtml: string): boolean =>
  bodyHtml.includes('<a href="') || TYPED_ADDRESS.test(boardBodyText(bodyHtml));
