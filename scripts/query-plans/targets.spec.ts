/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { MODEL_DEFINITIONS } from '@fakefour/data-models';

import { ArtistRepository } from '@/lib/repositories/artist-repository';
import { BoardVoteRepository } from '@/lib/repositories/board-vote-repository';
import { FeaturedArtistRepository } from '@/lib/repositories/featured-artist-repository';
import { ReleaseRepository } from '@/lib/repositories/release-repository';
import { VenueRepository } from '@/lib/repositories/tours/venue-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import {
  fakeModel,
  fakeQuery,
  useFakeModels,
  type FakeModel,
  type FakeQuery,
} from '@/test-utils/fake-data-model';
import { lineOf } from '@/test-utils/repository-sources';

import { TARGETS } from './targets';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

describe('TARGETS', () => {
  it('declares acceptable leading fields for every target', () => {
    const allHaveLeadingFields = TARGETS.every((t) => t.acceptableLeadingFields.length > 0);

    expect(allHaveLeadingFields).toBe(true);
  });

  it('every requiredKeyPrefix starts with an acceptable leading field', () => {
    const consistent = TARGETS.every(
      (t) => !t.requiredKeyPrefix || t.acceptableLeadingFields.includes(t.requiredKeyPrefix[0])
    );

    expect(consistent).toBe(true);
  });

  // Both spotlight reads sort by position, then the newest featured date. An
  // index led by the featured date applies to the carousel's window and
  // cannot give that order, so neither read is passed on one.
  it('holds both spotlight reads to the index that gives their order', () => {
    const spotlights = TARGETS.filter(({ model }) => model === 'featuredArtist');

    expect(
      spotlights.map(({ label, acceptableLeadingFields, requiredKeyPrefix }) => ({
        label,
        acceptableLeadingFields,
        requiredKeyPrefix,
      }))
    ).toEqual([
      {
        label: 'FeaturedArtist.findFeatured (carousel)',
        acceptableLeadingFields: ['position'],
        requiredKeyPrefix: ['position', 'featuredOn'],
      },
      {
        label: 'FeaturedArtist.findAll (position + featuredOn)',
        acceptableLeadingFields: ['position'],
        requiredKeyPrefix: ['position', 'featuredOn'],
      },
    ]);
  });
});

// A target is worth its plan only while it is the read the application
// sends. The filters here were once copies written by hand, and four went
// stale: null tests from before Mongoose (ADR-0036), an old sort, a missing
// clause. The check then passed on plans of reads nobody sent. So each target
// is held to its repository: the call below is made on models that answer
// nothing, and what it asked of the target's model is compared with the target.

/** The moment the carousel target is planned at. */
const CAROUSEL_AT = new Date('2026-06-17T00:00:00Z');

/** The moment the Trending target counts votes from. */
const VOTES_SINCE = new Date('2026-12-16T00:00:00Z');

/** The repository call each target stands for, by the target's label. */
const REPOSITORY_CALLS = new Map<string, () => Promise<unknown>>([
  ['Artist admin listing (sort createdAt desc)', () => ArtistRepository.findMany({})],
  ['User.findAdmins (role = admin)', () => UserRepository.findAdmins()],
  [
    'FeaturedArtist.findFeatured (carousel)',
    () => FeaturedArtistRepository.findFeatured(CAROUSEL_AT, 1),
  ],
  ['Release.findPublished (public catalog)', () => ReleaseRepository.findPublished({})],
  ['FeaturedArtist.findAll (position + featuredOn)', () => FeaturedArtistRepository.findAll({})],
  ['Venue.findRecent (createdAt sort)', () => VenueRepository.findRecent()],
  [
    'User.findSmsOptedInUsers (allowSmsNotifications + phone)',
    () => UserRepository.findSmsOptedInUsers(),
  ],
  ['Release published count (publishedAt)', () => ReleaseRepository.count({ published: true })],
  [
    'BoardVote.countByTopicSince (createdAt range)',
    () => BoardVoteRepository.countByTopicSince(VOTES_SINCE),
  ],
]);

/** A read a repository sent: the model asked, its filter, and the query its sort is chained onto. */
interface IssuedRead {
  model: string;
  filter: unknown;
  query: FakeQuery;
}

/** A model with no rows, which notes in `reads` each find, count and aggregate it is sent. */
const emptyModel = (model: string, reads: IssuedRead[]): FakeModel => {
  const fake = fakeModel();
  const noteAndAnswer =
    (answer: unknown) =>
    (filter: unknown): FakeQuery => {
      const query = fakeQuery(answer);
      reads.push({ model, filter, query });
      return query;
    };
  fake.find.mockImplementation(noteAndAnswer([]));
  fake.countDocuments.mockImplementation(noteAndAnswer(0));
  // A count by group is an aggregate: what it reads is its first stage's `$match`.
  fake.aggregate.mockImplementation((pipeline: Array<{ $match?: unknown }>) =>
    noteAndAnswer([])(pipeline.at(0)?.$match)
  );
  // The artist listing asks which of its rows have a display image.
  fake.distinct.mockImplementation(() => fakeQuery([]));
  return fake;
};

/** The filter and sort of the first read sent to `model`. */
const firstReadOf = (
  model: string,
  reads: IssuedRead[]
): { filter: unknown; sort: unknown } | undefined => {
  const read = reads.find((sent) => sent.model === model);
  return (
    read && {
      filter: read.filter,
      sort: read.query.chain.find(([method]) => method === 'sort')?.at(1),
    }
  );
};

/** A null test: the filter kit spells it (`isUnset`, `isPresent`), a target never does. */
const NULL_TEST = /\bnull\b|\$ne\b|\$exists\b/g;

/** A source with its comment lines blanked, so a hit keeps its line number. */
const withoutComments = (source: string): string =>
  source
    .split('\n')
    .map((line) => (/^ *(?:\/\/|\/\*|\*)/.test(line) ? '' : line))
    .join('\n');

/** Each null test a source writes by hand, as `line: text`. */
const handWrittenNullTests = (source: string): string[] => {
  const code = withoutComments(source);
  return [...code.matchAll(NULL_TEST)].map((match) => `${lineOf(code, match.index)}: ${match[0]}`);
};

describe('TARGETS, held to the repositories', () => {
  let reads: IssuedRead[];

  beforeEach(() => {
    reads = [];
    useFakeModels(
      Object.fromEntries(
        Object.keys(MODEL_DEFINITIONS).map((model) => [model, emptyModel(model, reads)])
      )
    );
  });

  it.each(TARGETS.map((target) => [target.label, target] as const))(
    '%s is the read its repository sends',
    async (label, { model, filter, sort }) => {
      await REPOSITORY_CALLS.get(label)?.();

      expect(firstReadOf(model, reads)).toEqual({ filter, sort });
    }
  );
});

describe('TARGETS, as written', () => {
  it('names the repository call behind every target, and no other', () => {
    expect([...REPOSITORY_CALLS.keys()]).toEqual(TARGETS.map(({ label }) => label));
  });

  it('flags a null test written by hand, and nothing built from a fragment', () => {
    expect(
      handWrittenNullTests(
        [
          'filter: userFilter.smsReachable,',
          '// publishedAt is `$ne null`, a range',
          'filter: { publishedAt: { $ne: null } },',
          'filter: { deletedOn: { $exists: false } },',
        ].join('\n')
      )
    ).toEqual(['3: $ne', '3: null', '4: $exists']);
  });

  it('writes no null test by hand: the fragments the repositories use spell them', () => {
    expect(handWrittenNullTests(readFileSync(join(__dirname, 'targets.ts'), 'utf8'))).toEqual([]);
  });
});
