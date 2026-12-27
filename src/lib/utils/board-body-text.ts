/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import sanitizeHtml from 'sanitize-html';

/**
 * What a stored message body says, read out of its HTML. It decides nothing
 * about what a body may hold, which is `sanitize-board-html`'s, and is free
 * of `server-only` so a maintenance script can read bodies the same way.
 */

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

/** A stored body without its mentions of members who are there. */
export const withoutMentions = (bodyHtml: string): string =>
  bodyHtml.replace(/<strong data-mention="[^"]*">[^<]*<\/strong>/g, ' ');

/** An address with its percent-encoding undone, or as it is when it cannot be. */
const readableAddress = (address: string): string => {
  try {
    return decodeURIComponent(address);
  } catch {
    return address;
  }
};

/** The address of each link a stored body holds, as a person reads it. */
export const boardBodyLinks = (bodyHtml: string): string[] =>
  [...bodyHtml.matchAll(/<a href="([^"]*)"/g)].map(([, href = '']) =>
    readableAddress(decodeEntities(href))
  );
