/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** One stretch of a message, as it is written in the editor. */
export type Segment =
  | { kind: 'text'; text: string; mark?: 'bold' | 'italic' }
  | { kind: 'link'; url: string }
  | { kind: 'paragraph' };

/** A message, in the order it is typed. */
export type Body = readonly Segment[];

const readSegment = (segment: Segment): string => {
  switch (segment.kind) {
    case 'text':
      return segment.text;
    case 'link':
      return segment.url;
    case 'paragraph':
      return '\n';
  }
};

/** What a reader sees of a message, its paragraphs on lines of their own. */
export const bodyText = (body: Body): string => body.map(readSegment).join('');

/** The words of a message, however its lines are kept: two that match say the same thing. */
export const plainWords = (text: string): string => text.replaceAll(/\s+/g, ' ').trim();
