/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { deleteRows, insertRow } from '@/test-utils/contract-db/contract-database';

import { ArtistRepository } from './artist-repository';
import { BannerNotificationRepository } from './banner-notification-repository';
import { BoardMemberRepository } from './board-member-repository';
import { BoardMessageRepository } from './board-message-repository';
import { BoardTopicRepository } from './board-topic-repository';
import { PlaylistRepository } from './playlist-repository';
import { ProducerRepository } from './producer-repository';
import { ReleaseRepository } from './release-repository';
import { TourRepository } from './tours/tour-repository';
import { VenueRepository } from './tours/venue-repository';
import { UserRepository } from './user-repository';
import { VideoRepository } from './video-repository';

// Contract: on a real MongoDB, the site's searches read what was typed as
// text. `filter-kit.contract.spec.ts` proves the helpers; this proves the
// reads built from them, through the repositories a visitor's request
// reaches. Before the helpers, a term holding `(` failed each of these with
// "Invalid Regex" (error 51111), and a dot matched any character. Runs only
// under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const NOBODY = '0'.repeat(24);

/** Terms a regular expression would not compile, or would read as a pattern. */
const PATTERN_SYNTAX = ['(', '[', '*', '\\', '.*', 'a{2', '(?<x'];

const usernames = async (rows: Promise<Array<{ username: string | null }>>): Promise<string[]> =>
  (await rows).map(({ username }) => (username ?? '').slice(prefix.length)).sort();

// Every row is seeded here: the tests run shuffled and only read.
beforeAll(async () => {
  for (const name of ['a.c', 'abc', '(x']) {
    await insertRow('producer', { name: `${prefix}${name}` });
    await insertRow('user', {
      email: `${prefix}${name}@example.com`,
      username: `${prefix}${name}`,
    });
  }
});

afterAll(async () => {
  await deleteRows('producer', { name: { startsWith: prefix } });
  await deleteRows('user', { email: { startsWith: prefix } });
});

describe('the site’s searches read a term as text (Docker Mongo contract)', () => {
  describe.each(PATTERN_SYNTAX)('for the term %s', (term) => {
    it('the public video search and listing answer', async () => {
      await expect(VideoRepository.searchPublished(term, 5)).resolves.toEqual(expect.any(Array));
      await expect(VideoRepository.findPublished({ search: term })).resolves.toEqual(
        expect.any(Array)
      );
    });

    it('the public release listing answers', async () => {
      await expect(ReleaseRepository.findPublished({ search: term })).resolves.toEqual(
        expect.any(Array)
      );
    });

    it('the home page’s artist search answers', async () => {
      await expect(ArtistRepository.searchForHomeNav({ search: term })).resolves.toEqual(
        expect.any(Array)
      );
    });

    it('the public tour search answers', async () => {
      await expect(TourRepository.findAllPublic({ search: term, take: 5 })).resolves.toEqual(
        expect.any(Array)
      );
    });

    it('the public playlist track search answers', async () => {
      await expect(PlaylistRepository.searchPublicTrackItems(term, NOBODY, 5)).resolves.toEqual(
        expect.any(Array)
      );
    });

    it('the board’s message search answers', async () => {
      await expect(BoardTopicRepository.findIdsAbout(term)).resolves.toEqual(expect.any(Array));
      await expect(BoardMemberRepository.findAuthorsByUsernameContaining(term)).resolves.toEqual(
        expect.any(Array)
      );
      await expect(
        BoardMessageRepository.search(
          { text: term, authorIds: ['a'.repeat(24)], topicIds: ['b'.repeat(24)] },
          5
        )
      ).resolves.toEqual({ total: expect.any(Number), rows: expect.any(Array) });
    });

    it('the board’s topic lists answer, those of a tag too', async () => {
      const page = { skip: 0, take: 5, search: term };

      await expect(BoardTopicRepository.findRun({ ...page, newestFirst: true })).resolves.toEqual(
        expect.any(Array)
      );
      await expect(
        BoardTopicRepository.findPicked({ ...page, pick: { kind: 'category', value: 'GENERAL' } })
      ).resolves.toEqual(expect.any(Array));
    });

    it('the admins’ list of users answers', async () => {
      await expect(UserRepository.findPage({ search: term, skip: 0, take: 5 })).resolves.toEqual(
        expect.any(Array)
      );
    });

    it('the name lookups answer', async () => {
      await expect(ReleaseRepository.findByTitleInsensitive(term)).resolves.toBeNull();
      await expect(VenueRepository.findByName(term)).resolves.toEqual([]);
      await expect(BannerNotificationRepository.searchByContent(term, 5)).resolves.toEqual(
        expect.any(Array)
      );
    });
  });

  describe('the producer search', () => {
    it('finds a name by the parenthesis in it', async () => {
      const found = await ProducerRepository.search(`${prefix}(`, 5);

      expect(found.map(({ name }) => name)).toEqual([`${prefix}(x`]);
    });

    it('reads a dot as a dot, not as any character', async () => {
      const found = await ProducerRepository.search(`${prefix}a.c`, 5);

      expect(found.map(({ name }) => name)).toEqual([`${prefix}a.c`]);
    });
  });

  describe('the username lookup', () => {
    it('resolves whole usernames, whatever the case, and nothing a pattern would', async () => {
      expect(
        await usernames(
          BoardMemberRepository.findAuthorsByUsernames([`${prefix}A.C`, `${prefix}(X`])
        )
      ).toEqual(['(x', 'a.c']);
    });
  });

  describe('the email lookup', () => {
    it('finds the one user with an email, whatever the case, and nobody a pattern would', async () => {
      const found = (email: string) => usernames(UserRepository.findRolesByEmail(email));

      expect([
        await found(`${prefix.toUpperCase()}A.C@Example.COM`),
        await found(`${prefix}a.c@example.co`),
        await found(`${prefix}.*@example.com`),
      ]).toEqual([['a.c'], [], []]);
    });
  });
});
