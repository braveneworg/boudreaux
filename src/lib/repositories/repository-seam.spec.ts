/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { posix } from 'node:path';

import { appSources } from '@/test-utils/app-sources';
import { lineOf, repositorySources } from '@/test-utils/repository-sources';
import type { RepositorySource } from '@/test-utils/repository-sources';

// A repository's failure leaves as a `DataError` because the repository is
// declared through `repository()` (`_internal/repository.ts`, ADR-0037), which
// translates every method; a module only declared repositories reach translates
// nothing. This spec is the seam: it fails on a repository declared any other
// way, and on a query wrapped by hand in such a module. It is also where "which
// files are repositories" lives: every `*-repository.ts` here, at any depth.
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

/** A value a source exports, its own or another module's. A type is not one. */
const EXPORTED_VALUE = /^export (?!type\b|interface\b)[^\n]*/gm;

/**
 * An export declared through the edge: a call of it, with type arguments or without
 * (`docs/lessons/testing/a-search-for-a-call-misses-the-call-with-type-arguments.md`).
 */
const DECLARED = /^export const \w+ = repository\s*[<(]/;

/** The edge brought in from its own module, so `repository` is not another function. */
const EDGE_IMPORT = /^import \{ repository \} from '[^'\n]*\/_internal\/repository';$/m;

/** What wraps one query by hand. The name alone: an import or a comment counts. */
const HAND_WRAP = /\brunQuery\b/g;

/** What reads or writes the database: a model, or the connection. */
const TOUCHES_DATABASE = /\bdataModel\b|\bdataConnection\b/;

/** A quoted path to a repository source: relative, or through the alias. */
const QUOTED_PATH = /(['"`])(\.{1,2}\/[^'"`\s]*|@\/lib\/repositories\/[^'"`\s]*)\1/g;

/** An import of something under `repositories/`, from anywhere in the app. */
const REPOSITORIES_IMPORT =
  /\b(?:from|import)\s*\(?\s*['"`][^'"`\s]*\/repositories\/([^'"`\s]+)['"`]/g;

const ALIAS = '@/lib/repositories';

/** Whether every value a repository's source exports is declared through the edge. */
const isDeclared = (source: string): boolean => {
  const exported = source.match(EXPORTED_VALUE) ?? [];
  return (
    EDGE_IMPORT.test(source) && exported.length > 0 && exported.every((line) => DECLARED.test(line))
  );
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

/** The line that brings the edge into a repository's source. */
const EDGE = "import { repository } from '@/lib/repositories/_internal/repository';\n";

/** Two declared repositories, one of them in a folder, and one that is still a class. */
const SAMPLE: RepositorySource[] = Object.entries({
  '/artist-repository.ts': `${EDGE}import './_internal/artist-reads';\nexport const A = repository({});`,
  '/tours/venue-repository.ts': `${EDGE}import '../_internal/rows';\nimport '@/lib/repositories/_internal/venue-reads';\nexport const V = repository<Methods>({});`,
  '/release-repository.ts': "import './_internal/rows';\nexport class ReleaseRepository {}",
  '/_internal/artist-reads.ts': "import './artist-filter';\ndataModel('artist')",
  '/_internal/artist-filter.ts': 'export const filter = {};',
  '/_internal/venue-reads.ts': "dataModel('venue')",
  '/_internal/rows.ts': 'export const rows = [];',
}).map(([path, source]) => ({ path, source }));

describe('the repository seam', () => {
  it('tells a declared repository from a class, and from one that exports a value beside it', () => {
    const declared = `${EDGE}export const ArtistRepository = repository({`;

    expect(
      [
        declared,
        `${EDGE}export const ArtistRepository = repository<Methods>({`,
        `export type { Artist } from './types';\n${declared}`,
        'export class ArtistRepository {',
        `${declared}\nexport const findArtist = async () => null;`,
        `${declared}\nexport { helper } from './helper';`,
        `${declared}\nconst raw = async () => null;\nexport { raw };`,
        `${declared}\nexport * from './helper';`,
        `${EDGE}export const ArtistRepository = repository;`,
        'const repository = (methods) => methods;\nexport const ArtistRepository = repository({',
        "export type { Artist } from './types';",
      ].map(isDeclared)
    ).toEqual([true, true, true, false, false, false, false, false, false, false, false]);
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
      'const spelled = await import(`@/lib/repositories/_internal/artist-reads`);',
    ].join('\n');

    expect(importsOfAny(['/_internal/artist-reads.ts'], { path: 'lib/x.ts', source })).toEqual([
      'lib/x.ts:1: _internal/artist-reads',
      'lib/x.ts:2: _internal/artist-reads.ts',
      'lib/x.ts:3: _internal/artist-reads',
      'lib/x.ts:6: _internal/artist-reads',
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
