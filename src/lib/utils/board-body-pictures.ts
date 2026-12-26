/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import sanitizeHtml from 'sanitize-html';

import { BOARD_PICTURE_ALT_MAX, toBoardPictureWrap } from '@/lib/constants/board-pictures';
import type { BoardPictureRef } from '@/lib/types/domain/board-picture';
import { isValidObjectId } from '@/lib/utils/validation/object-id';

/**
 * The pictures in a message's body (ADR-0039). A body holds a picture as an
 * empty `<figure>` that names it by id and says how the text wraps it, and
 * never an address: what a reader is shown is decided when they read it.
 */

/** The attributes a stored figure keeps. */
export const BOARD_FIGURE_ATTRIBUTES = ['data-picture', 'data-wrap'];

/**
 * A figure as it is stored, or `null` for one that names no picture. What
 * the picture shows and plays is the picture's own, and is not kept here.
 */
export const storedFigureAttributes = (
  attribs: sanitizeHtml.Attributes
): sanitizeHtml.Attributes | null => {
  const id = attribs['data-picture'] ?? '';

  return isValidObjectId(id)
    ? { 'data-picture': id, 'data-wrap': toBoardPictureWrap(attribs['data-wrap']) }
    : null;
};

const FIGURE_OPENS = /<figure data-picture="([^"]*)"[^>]*>/g;
const FIGURE_CLOSES = /<\/figure>/g;

/**
 * Close each figure of a sanitized body where it opens. A picture stands in
 * for the whole figure on the page, so anything typed inside one would be
 * posted and never shown; this leaves it beside the picture instead. A
 * picture is shown once: a figure that repeats one is dropped, so a body
 * cannot draw more pictures than a message may hold.
 */
export const emptyFigures = (body: string): string => {
  const shown = new Set<string>();

  return body.replace(FIGURE_CLOSES, '').replace(FIGURE_OPENS, (open, pictureId: string) => {
    if (shown.has(pictureId)) {
      return '';
    }
    shown.add(pictureId);

    return `${open}</figure>`;
  });
};

/**
 * The pictures an editor's HTML asks to post, once each, in order: the id,
 * the description and the song of each. It is read before the body is
 * sanitized, which keeps only the id and the wrap.
 *
 * @param html - Untrusted HTML from the message editor.
 */
export const boardBodyPictures = (html: string): BoardPictureRef[] => {
  const found = new Map<string, BoardPictureRef>();

  sanitizeHtml(html, {
    allowedTags: ['figure'],
    allowedAttributes: {},
    transformTags: {
      figure: (tagName, attribs) => {
        const pictureId = attribs['data-picture'] ?? '';
        const song = attribs['data-song'] ?? '';
        if (isValidObjectId(pictureId)) {
          found.set(pictureId, {
            pictureId,
            alt: (attribs['data-alt'] ?? '').trim().slice(0, BOARD_PICTURE_ALT_MAX),
            songFileId: isValidObjectId(song) ? song : null,
          });
        }

        return { tagName, attribs: {} };
      },
    },
  });

  return [...found.values()];
};
