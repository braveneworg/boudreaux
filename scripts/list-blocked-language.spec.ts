/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { decodeText } from '@/lib/language-filter/encoded-text';
import { SEXUAL_WORD, SLUR, SWEAR_WORD } from '@/test-utils/blocked-words';

import { formatReport, listBlockedLanguage } from './list-blocked-language';

import type { LanguageReader } from './list-blocked-language';

const SHOWN = new Date('2026-01-01T00:00:00.000Z');

/** A database holding these rows; every other collection is empty. */
const holding = (rows: Record<string, object[]>): LanguageReader => ({
  find: (async (model: string) => new Map(Object.entries(rows)).get(model) ?? []) as never,
});

describe('listBlockedLanguage', () => {
  it('names each stored field the filter would refuse, and quotes nothing of a user', async () => {
    const database = holding({
      user: [
        { id: 'u1', username: `Big${SLUR}`, firstName: SLUR, city: decodeText('Q29vbiBSYXBpZHM=') },
        { id: 'u2', username: 'raccoon77', firstName: SEXUAL_WORD, lastName: null },
        { id: 'u3', username: null },
      ],
      boardTopic: [
        { id: 't1', title: `No ${SLUR}s`, description: '', tags: ['flexi', SEXUAL_WORD] },
      ],
      boardMessage: [
        { id: 'm1', bodyHtml: `<p>${SWEAR_WORD} yes</p>` },
        { id: 'm2', bodyHtml: `<p>you ${SLUR}</p>` },
        { id: 'm3', bodyHtml: `<p><a href="https://x.example/${SEXUAL_WORD}">this</a></p>` },
        {
          id: 'm4',
          bodyHtml: `<p><strong data-mention="${SEXUAL_WORD}_d">@${SEXUAL_WORD}_d</strong> hi</p>`,
        },
      ],
      boardPicture: [{ id: 'p1', alt: `a ${SEXUAL_WORD}` }],
      boardAttachment: [{ id: 'a1', fileName: `${SLUR}.mp3` }],
    });

    await expect(listBlockedLanguage(database)).resolves.toEqual([
      { record: 'user', id: 'u1', field: 'username', kind: 'hateful', word: null },
      { record: 'user', id: 'u1', field: 'firstName', kind: 'hateful', word: null },
      { record: 'topic', id: 't1', field: 'title', kind: 'hateful', word: `${SLUR}s` },
      { record: 'topic', id: 't1', field: 'tags', kind: 'sexual', word: SEXUAL_WORD },
      { record: 'message', id: 'm2', field: 'body', kind: 'hateful', word: SLUR },
      { record: 'message', id: 'm3', field: 'link', kind: 'sexual', word: SEXUAL_WORD },
      { record: 'picture', id: 'p1', field: 'description', kind: 'sexual', word: SEXUAL_WORD },
      { record: 'attachment', id: 'a1', field: 'fileName', kind: 'hateful', word: SLUR },
    ]);
  });

  it('leaves out what the label’s own artists and releases are called', async () => {
    const database = holding({
      artist: [
        {
          id: 'x1',
          displayName: `${SLUR} Machine`,
          firstName: '',
          surname: '',
          publishedOn: SHOWN,
        },
      ],
      release: [{ id: 'r1', title: `${SEXUAL_WORD} Robin Revival`, publishedAt: SHOWN }],
      boardMessage: [
        { id: 'm1', bodyHtml: `<p>${SLUR} Machine, ${SEXUAL_WORD} Robin Revival</p>` },
      ],
    });

    await expect(listBlockedLanguage(database)).resolves.toEqual([]);
  });
});

describe('listBlockedLanguage, for names nobody can see', () => {
  it('lists what only a draft or a deleted release is called', async () => {
    const database = holding({
      artist: [{ id: 'x1', displayName: `${SLUR} Draft`, publishedOn: null, deletedOn: null }],
      release: [
        { id: 'r1', title: `${SEXUAL_WORD} Robin Gone`, publishedAt: SHOWN, deletedOn: SHOWN },
      ],
      boardMessage: [
        { id: 'm1', bodyHtml: `<p>${SLUR} Draft</p>` },
        { id: 'm2', bodyHtml: `<p>${SEXUAL_WORD} Robin Gone</p>` },
      ],
    });

    await expect(listBlockedLanguage(database)).resolves.toHaveLength(2);
  });
});

describe('formatReport', () => {
  it('prints the count and one line for each field', () => {
    expect(
      formatReport([
        { record: 'user', id: 'u1', field: 'username', kind: 'hateful', word: null },
        { record: 'message', id: 'm2', field: 'body', kind: 'sexual', word: SEXUAL_WORD },
      ])
    ).toBe(
      [
        'The language filter would refuse 2 stored field(s)',
        '- user u1, username: hateful',
        `- message m2, body: sexual “${SEXUAL_WORD}”`,
      ].join('\n')
    );
  });
});
