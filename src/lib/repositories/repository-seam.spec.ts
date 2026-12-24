/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { posix } from 'node:path';

import { appSources } from '@/test-utils/app-sources';
import { lineOf, repositorySources } from '@/test-utils/repository-sources';
import type { RepositorySource } from '@/test-utils/repository-sources';

// A repository's failure leaves as a `DataError` because the repository is
// declared through `repository()` (`_internal/repository.ts`, ADR-0037),
// which translates every member; nothing below that edge translates. This
// spec is the seam: a repository declared any other way fails here, and so
// does a query wrapped by hand behind a declared one.
//
// It is also where "which files are repositories" lives: every
// `*-repository.ts` under `src/lib/repositories`, at any depth.
const IS_REPOSITORY = /-repository\.ts$/;

/**
 * The repositories that still wrap each query themselves, until their stage
 * of ADR-0037 declares them. The list only shrinks: a file is taken out in
 * the commit that declares it, and nothing is added.
 */
const NOT_YET_DECLARED = [
  '/abuse-report-repository.ts',
  '/artist-bio-image-repository.ts',
  '/artist-bio-link-repository.ts',
  '/artist-credit-repository.ts',
  '/artist-repository.ts',
  '/banned-identity-repository.ts',
  '/banner-notification-repository.ts',
  '/board-attachment-repository.ts',
  '/board-member-repository.ts',
  '/board-message-repository.ts',
  '/board-moderation-repository.ts',
  '/board-topic-repository.ts',
  '/board-vote-repository.ts',
  '/download-event-repository.ts',
  '/featured-artist-repository.ts',
  '/image-repository.ts',
  '/playlist-repository.ts',
  '/producer-repository.ts',
  '/purchase-repository.ts',
  '/release-digital-format-file-repository.ts',
  '/release-digital-format-repository.ts',
  '/release-repository.ts',
  '/site-settings-repository.ts',
  '/sms-blast-repository.ts',
  '/tours/image-repository.ts',
  '/tours/tour-date-image-repository.ts',
  '/tours/tour-date-repository.ts',
  '/tours/tour-repository.ts',
  '/tours/venue-repository.ts',
  '/user-download-quota-repository.ts',
  '/user-repository.ts',
  '/video-artist-repository.ts',
  '/video-enrichment-suggestion-repository.ts',
  '/video-repository.ts',
  '/visitor-identity-repository.ts',
];

/** A value a source declares and exports: not a type, and not a re-export. */
const EXPORTED_VALUE = /^export (?!type\b|interface\b|\{|\*)[^\n]*/gm;

/**
 * An export declared through the edge. It asks for the name alone, so a call
 * with type arguments, `repository<Members>(`, counts too
 * (`docs/lessons/testing/a-search-for-a-call-misses-the-call-with-type-arguments.md`).
 */
const DECLARED = /^export const \w+ = repository\b/;

/** What wraps one query by hand. The name alone: an import or a comment counts. */
const HAND_WRAP = /\brunQuery\b/g;

/** What reads or writes the database: a model, or the connection. */
const TOUCHES_DATABASE = /\bdataModel\b|\bdataConnection\b/;

/** A quoted path to a repository source: relative, or through the alias. */
const QUOTED_PATH = /(['"`])(\.{1,2}\/[^'"`\s]*|@\/lib\/repositories\/[^'"`\s]*)\1/g;

/** An import of something under `repositories/`, from anywhere in the app. */
const REPOSITORIES_IMPORT = /\b(?:from|import)\s*\(?\s*['"][^'"\s]*\/repositories\/([^'"\s]+)['"]/g;

const ALIAS = '@/lib/repositories';

/** Whether every value a repository's source exports is declared through the edge. */
const isDeclared = (source: string): boolean => {
  const exported = source.match(EXPORTED_VALUE) ?? [];
  return exported.length > 0 && exported.every((line) => DECLARED.test(line));
};

/** The path a quoted path names, as `repositorySources` spells it. */
const namedBy = (importer: string, quoted: string): string =>
  `${quoted.startsWith(ALIAS) ? quoted.slice(ALIAS.length) : posix.join(posix.dirname(importer), quoted)}.ts`;

/** What the scan finds in a set of repository sources. */
interface Scan {
  /** The repositories not declared through the edge. */
  undeclared: string[];
  /** The declared repositories, and each source only declared ones reach. */
  behindTheEdge: string[];
  /** Each source, other than a repository, that reaches the database. */
  databaseModules: string[];
}

const scan = (sources: RepositorySource[]): Scan => {
  const sourceAt = new Map(sources.map(({ path, source }) => [path, source]));
  const importsOf = (path: string): string[] =>
    [...(sourceAt.get(path) ?? '').matchAll(QUOTED_PATH)]
      .map(({ 2: quoted = '' }) => namedBy(path, quoted))
      .filter((named) => sourceAt.has(named));
  const reachOf = (start: string, reached = new Set<string>()): Set<string> => {
    if (reached.has(start)) return reached;
    reached.add(start);
    for (const named of importsOf(start)) reachOf(named, reached);
    return reached;
  };
  const reachOfAll = (paths: string[]): Set<string> =>
    new Set(paths.flatMap((path) => [...reachOf(path)]));

  const repositories = [...sourceAt.keys()].filter((path) => IS_REPOSITORY.test(path));
  const undeclared = repositories.filter((path) => !isDeclared(sourceAt.get(path) ?? ''));
  const stillWrapping = reachOfAll(undeclared);
  return {
    undeclared: undeclared.sort(),
    behindTheEdge: [...reachOfAll(repositories)].filter((path) => !stillWrapping.has(path)).sort(),
    databaseModules: [...sourceAt.keys()]
      .filter((path) => !IS_REPOSITORY.test(path))
      .filter((path) =>
        [...reachOf(path)].some((reached) => TOUCHES_DATABASE.test(sourceAt.get(reached) ?? ''))
      )
      .sort(),
  };
};

/** Each import, in a source outside the repositories, of one of these repository sources. */
const importsOfAny = (modules: string[], { path, source }: RepositorySource): string[] =>
  [...source.matchAll(REPOSITORIES_IMPORT)]
    .filter(({ 1: named = '' }) => modules.includes(`/${named.replace(/\.ts$/, '')}.ts`))
    .map(({ 1: named, index }) => `${path}:${lineOf(source, index)}: ${named}`);

const SAMPLE: RepositorySource[] = [
  {
    path: '/artist-repository.ts',
    source:
      "import { reads } from './_internal/artist-reads';\nexport const A = repository(reads);",
  },
  {
    path: '/tours/venue-repository.ts',
    source:
      "import { rows } from '../_internal/rows';\nimport { own } from '@/lib/repositories/_internal/venue-reads';\nexport const V = repository<Members>(own);",
  },
  {
    path: '/release-repository.ts',
    source: "import { rows } from './_internal/rows';\nexport class ReleaseRepository {}",
  },
  {
    path: '/_internal/artist-reads.ts',
    source: "import { filter } from './artist-filter';\ndataModel('artist')",
  },
  { path: '/_internal/artist-filter.ts', source: 'export const filter = {};' },
  { path: '/_internal/venue-reads.ts', source: "dataModel('venue')" },
  { path: '/_internal/rows.ts', source: 'export const rows = [];' },
];

describe('the repository seam', () => {
  it('tells a declared repository from a class, and from one that exports a value beside it', () => {
    const declared = 'export const ArtistRepository = repository({';

    expect(
      [
        declared,
        'export const ArtistRepository = repository<Members>({',
        `export type { Artist } from './types';\nexport { helper } from './helper';\n${declared}`,
        'export class ArtistRepository {',
        `${declared}\nexport const findArtist = async () => null;`,
        "export type { Artist } from './types';",
      ].map(isDeclared)
    ).toEqual([true, true, true, false, false, false]);
  });

  it('finds the undeclared, what only the declared reach, and what reaches the database', () => {
    expect(scan(SAMPLE)).toEqual({
      undeclared: ['/release-repository.ts'],
      behindTheEdge: [
        '/_internal/artist-filter.ts',
        '/_internal/artist-reads.ts',
        '/_internal/venue-reads.ts',
        '/artist-repository.ts',
        '/tours/venue-repository.ts',
      ],
      databaseModules: ['/_internal/artist-reads.ts', '/_internal/venue-reads.ts'],
    });
  });

  it('finds an import of a database module, whatever the spelling, and no other', () => {
    const source = [
      "import { reads } from '@/lib/repositories/_internal/artist-reads';",
      "import type { Reads } from '../repositories/_internal/artist-reads.ts';",
      "const lazy = await import('@/lib/repositories/_internal/artist-reads');",
      "import { filter } from '@/lib/repositories/_internal/artist-filter';",
      "import { ArtistRepository } from '@/lib/repositories/artist-repository';",
    ].join('\n');

    expect(importsOfAny(['/_internal/artist-reads.ts'], { path: 'lib/x.ts', source })).toEqual([
      'lib/x.ts:1: _internal/artist-reads',
      'lib/x.ts:2: _internal/artist-reads.ts',
      'lib/x.ts:3: _internal/artist-reads',
    ]);
  });

  it('scans the edge’s neighbours, so the scan is looking at the right tree', () => {
    const paths = repositorySources().map(({ path }) => path);

    expect(paths).toContain('/_internal/repository.ts');
    expect(paths).toContain('/tours/venue-repository.ts');
  });

  it('declares every repository through repository(), but for the ones not yet moved', () => {
    const { undeclared } = scan(repositorySources());

    expect(undeclared.filter((path) => !NOT_YET_DECLARED.includes(path))).toEqual([]);
  });

  it('lists as not yet moved no repository that is declared, or is not there', () => {
    const { undeclared } = scan(repositorySources());

    expect(NOT_YET_DECLARED.filter((path) => !undeclared.includes(path))).toEqual([]);
  });

  it('wraps no query by hand in a declared repository, or in a module only they reach', () => {
    const sources = repositorySources();
    const { behindTheEdge } = scan(sources);
    const offenders = sources
      .filter(({ path }) => behindTheEdge.includes(path))
      .flatMap(({ path, source }) =>
        [...source.matchAll(HAND_WRAP)].map(({ index }) => `${path}:${lineOf(source, index)}`)
      );

    expect(offenders).toEqual([]);
  });

  it('lets the app into the database only through a repository, where the edge is', () => {
    const { databaseModules } = scan(repositorySources());
    const offenders = appSources()
      .filter(({ path }) => !path.startsWith('lib/repositories/'))
      .flatMap((source) => importsOfAny(databaseModules, source));

    expect(offenders).toEqual([]);
  });
});
