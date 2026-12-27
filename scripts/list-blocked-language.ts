#!/usr/bin/env node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Read-only list of what the language filter would refuse today and was
 * stored before it was there: usernames, names and addresses, topics,
 * messages, and the descriptions and file names that go with them. An admin
 * decides what to do about each; nothing is changed here.
 *
 * A row says which record holds the word and never prints the rest of it,
 * so the list carries no one's name, address or message.
 *
 * Usage: `pnpm exec tsx scripts/list-blocked-language.ts`
 */

import dotenv from 'dotenv';

import { EVERY_ROW } from './database/filters';
import { openDatabase, type ToolDatabase } from './database/open-database';
import {
  findBlockedWord,
  hasSlurInName,
  usernameRefusalKind,
} from '../src/lib/language-filter/language-filter';
import { listedRelease, publicArtist } from '../src/lib/repositories/_internal/visibility';
import { deriveArtistDisplayName } from '../src/lib/utils/artist-display-name';
import { boardBodyLinks, boardBodyText, withoutMentions } from '../src/lib/utils/board-body-text';

import type { BlockedWordKind } from '../src/lib/language-filter/language-filter';

dotenv.config({ path: '.env.local' });
dotenv.config();

/** One stored field the filter would refuse. */
export interface BlockedLanguageRow {
  record: 'user' | 'topic' | 'message' | 'picture' | 'attachment';
  id: string;
  field: string;
  kind: BlockedWordKind;
  /** The word on the board; `null` for a user, whose field is not quoted. */
  word: string | null;
}

/** The reads the list needs, and no write. */
export type LanguageReader = Pick<ToolDatabase, 'find'>;

const NAME_FIELDS = ['firstName', 'lastName', 'addressLine1', 'addressLine2', 'city'] as const;

const usersRefused = async (database: LanguageReader): Promise<BlockedLanguageRow[]> => {
  const users = await database.find('user', EVERY_ROW);

  return users.flatMap((user) => {
    const kind = usernameRefusalKind(user.username ?? '');
    const values = new Map(Object.entries(user));
    const names = NAME_FIELDS.filter((field) => hasSlurInName(String(values.get(field) ?? '')));

    return [
      ...(kind === null ? [] : [{ field: 'username', kind }]),
      ...names.map((field) => ({ field, kind: 'hateful' as const })),
    ].map((found) => ({ record: 'user' as const, id: user.id, word: null, ...found }));
  });
};

/** What the label's artists and releases anyone can see are called, which the board may say. */
const labelNames = async (database: LanguageReader): Promise<string[]> => {
  const [artists, releases] = await Promise.all([
    database.find('artist', EVERY_ROW),
    database.find('release', EVERY_ROW),
  ]);

  return [
    ...artists.filter(publicArtist.matches).map(deriveArtistDisplayName),
    ...releases.filter(listedRelease.matches).map(({ title }) => title),
  ];
};

/** One text a member wrote on the board, and where it is stored. */
type StoredText = Pick<BlockedLanguageRow, 'record' | 'id' | 'field'> & { text: string };

const boardTexts = async (database: LanguageReader): Promise<StoredText[]> => {
  const [topics, messages, pictures, attachments] = await Promise.all([
    database.find('boardTopic', EVERY_ROW),
    database.find('boardMessage', EVERY_ROW),
    database.find('boardPicture', EVERY_ROW),
    database.find('boardAttachment', EVERY_ROW),
  ]);

  return [
    ...topics.flatMap(({ id, title, description, tags }) => [
      { record: 'topic' as const, id, field: 'title', text: title },
      { record: 'topic' as const, id, field: 'description', text: description },
      ...tags.map((text) => ({ record: 'topic' as const, id, field: 'tags', text })),
    ]),
    ...messages.flatMap(({ id, bodyHtml }) => [
      {
        record: 'message' as const,
        id,
        field: 'body',
        text: boardBodyText(withoutMentions(bodyHtml)),
      },
      ...boardBodyLinks(bodyHtml).map((text) => ({
        record: 'message' as const,
        id,
        field: 'link',
        text,
      })),
    ]),
    ...pictures.map(({ id, alt }) => ({
      record: 'picture' as const,
      id,
      field: 'description',
      text: alt,
    })),
    ...attachments.map(({ id, fileName }) => ({
      record: 'attachment' as const,
      id,
      field: 'fileName',
      text: fileName,
    })),
  ];
};

/** Every stored field the language filter would refuse: users first, then the board. */
export const listBlockedLanguage = async (
  database: LanguageReader
): Promise<BlockedLanguageRow[]> => {
  const [users, names, texts] = await Promise.all([
    usersRefused(database),
    labelNames(database),
    boardTexts(database),
  ]);
  const board = texts.flatMap(({ text, ...where }) => {
    // Most texts hold nothing, and the label's names are many: they are weighed only when one does.
    const blocked = findBlockedWord(text) && findBlockedWord(text, names);

    return blocked === null ? [] : [{ ...where, ...blocked }];
  });

  return [...users, ...board];
};

/** A plain-text report, one stored field per line. */
export const formatReport = (rows: readonly BlockedLanguageRow[]): string =>
  [
    `The language filter would refuse ${rows.length} stored field(s)`,
    ...rows.map(
      ({ record, id, field, kind, word }) =>
        `- ${record} ${id}, ${field}: ${kind}${word === null ? '' : ` “${word}”`}`
    ),
  ].join('\n');

const main = async (): Promise<void> => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const database = openDatabase(url);
  try {
    console.info(formatReport(await listBlockedLanguage(database)));
  } finally {
    await database.close();
  }
};

if (process.argv[1]?.endsWith('list-blocked-language.ts')) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
