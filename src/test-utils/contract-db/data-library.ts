/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { prisma } from '@/lib/prisma';

import { namedFields, type RowMatch, type SeedRow } from './documents';

import type { ContractModel } from './stored-rows';
import type { Prisma } from '@prisma/client';

/**
 * The one contract-spec module that knows which library the repositories
 * use. Contract specs reach that library through a repository; what no
 * repository offers is here: running a bare `where` fragment, writing a row
 * of any model, and making a step of a transaction fail. Moving to another
 * library (ADR-0036) rewrites this file. A spec still changes where it writes
 * a filter of its own beside the repository's fragment, in that library's
 * syntax.
 */

/** A row match as the library's filter: the same, but for one of several values. */
const toWhere = <M extends ContractModel>(model: M, match: RowMatch<M>): Record<string, unknown> =>
  Object.fromEntries(
    namedFields(model, match).map(([field, value]) => [
      field,
      Array.isArray(value) ? { in: value } : value,
    ])
  );

/** A fragment, asked only of the rows in scope. */
const within = <M extends ContractModel, W>(
  model: M,
  scope: RowMatch<M>,
  fragment: W
): { AND: W[] } => ({ ...toWhere(model, scope), AND: [fragment] });

/**
 * The rows of a spec's scope that a `where` fragment of their model matches,
 * as the library hands them back. Without a fragment, every row in scope.
 */
export const rowsMatching = {
  artist: (scope: RowMatch<'artist'>, fragment: Prisma.ArtistWhereInput = {}) =>
    prisma.artist.findMany({ where: within('artist', scope, fragment) }),
  artistBioImage: (
    scope: RowMatch<'artistBioImage'>,
    fragment: Prisma.ArtistBioImageWhereInput = {}
  ) => prisma.artistBioImage.findMany({ where: within('artistBioImage', scope, fragment) }),
  artistBioLink: (
    scope: RowMatch<'artistBioLink'>,
    fragment: Prisma.ArtistBioLinkWhereInput = {}
  ) => prisma.artistBioLink.findMany({ where: within('artistBioLink', scope, fragment) }),
  artistRelease: (
    scope: RowMatch<'artistRelease'>,
    fragment: Prisma.ArtistReleaseWhereInput = {}
  ) =>
    prisma.artistRelease.findMany({
      where: within('artistRelease', scope, fragment),
      include: { artist: true },
    }),
  bannedIdentity: (
    scope: RowMatch<'bannedIdentity'>,
    fragment: Prisma.BannedIdentityWhereInput = {}
  ) => prisma.bannedIdentity.findMany({ where: within('bannedIdentity', scope, fragment) }),
  boardMessage: (scope: RowMatch<'boardMessage'>, fragment: Prisma.BoardMessageWhereInput = {}) =>
    prisma.boardMessage.findMany({ where: within('boardMessage', scope, fragment) }),
  boardTopic: (scope: RowMatch<'boardTopic'>, fragment: Prisma.BoardTopicWhereInput = {}) =>
    prisma.boardTopic.findMany({ where: within('boardTopic', scope, fragment) }),
  featuredArtist: (
    scope: RowMatch<'featuredArtist'>,
    fragment: Prisma.FeaturedArtistWhereInput = {}
  ) => prisma.featuredArtist.findMany({ where: within('featuredArtist', scope, fragment) }),
  producer: (scope: RowMatch<'producer'>, fragment: Prisma.ProducerWhereInput = {}) =>
    prisma.producer.findMany({ where: within('producer', scope, fragment) }),
  release: (scope: RowMatch<'release'>, fragment: Prisma.ReleaseWhereInput = {}) =>
    prisma.release.findMany({ where: within('release', scope, fragment) }),
  releaseDigitalFormat: (
    scope: RowMatch<'releaseDigitalFormat'>,
    fragment: Prisma.ReleaseDigitalFormatWhereInput = {}
  ) =>
    prisma.releaseDigitalFormat.findMany({
      where: within('releaseDigitalFormat', scope, fragment),
    }),
  releasePurchase: (
    scope: RowMatch<'releasePurchase'>,
    fragment: Prisma.ReleasePurchaseWhereInput = {}
  ) => prisma.releasePurchase.findMany({ where: within('releasePurchase', scope, fragment) }),
  user: (scope: RowMatch<'user'>, fragment: Prisma.UserWhereInput = {}) =>
    prisma.user.findMany({ where: within('user', scope, fragment) }),
  video: (scope: RowMatch<'video'>, fragment: Prisma.VideoWhereInput = {}) =>
    prisma.video.findMany({ where: within('video', scope, fragment) }),
};

/** The `where` a fragment of one model is written in. */
export type FragmentWhere<M extends keyof typeof rowsMatching> = NonNullable<
  Parameters<(typeof rowsMatching)[M]>[1]
>;

/** The calls this module makes on a model it is handed by name. */
interface ModelDelegate {
  create: (args: { data: object }) => Promise<{ id: string }>;
  update: (args: { where: { id: string }; data: object }) => Promise<{ id: string }>;
  findMany: (args: { where: object; select: { id: true } }) => Promise<Array<{ id: string }>>;
}

// Safe: every `ContractModel` is the client name of a model, whose delegate has
// these calls. `stored-shape.contract.spec.ts` creates a row of each.
const delegateOf = (client: object, model: ContractModel): ModelDelegate =>
  Reflect.get(client, model) as ModelDelegate;

/** Store a row the way the repositories' own writes do, and answer its id. */
export const createThroughLibrary = async <M extends ContractModel>(
  model: M,
  row: SeedRow<M>
): Promise<string> => (await delegateOf(prisma, model).create({ data: row })).id;

/**
 * Update a row inside a bare transaction. A repository's own transactions
 * translate a failure themselves, which hides whether the client did.
 */
export const updateInBareTransaction = async <M extends ContractModel>(
  model: M,
  id: string,
  data: Partial<SeedRow<M>>
): Promise<void> => {
  await prisma.$transaction((tx) => delegateOf(tx, model).update({ where: { id }, data }));
};

/** The ids of every row matched, in id order. */
export type ReadRowIds = <M extends ContractModel>(
  model: M,
  match: RowMatch<M>
) => Promise<string[]>;

type TransactionClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** Reads through an open transaction, which sees what it has written and not committed. */
const readRowIdsIn =
  (tx: TransactionClient): ReadRowIds =>
  async (model, match) => {
    const rows = await delegateOf(tx, model).findMany({
      where: toWhere(model, match),
      select: { id: true },
    });
    return rows.map(({ id }) => id).sort();
  };

interface FailingStep {
  /** The model the failing step writes. */
  model: ContractModel;
  /** The client method the failing step calls. */
  operation: string;
  /** What the step rejects with. */
  error: Error;
  /** Runs in place of the step, inside the transaction, before it rejects. */
  beforeFailing: (readRowIds: ReadRowIds) => Promise<void>;
}

/** The transaction client with one step that rejects. */
const withFailingStep = (
  tx: TransactionClient,
  { model, operation, error, beforeFailing }: FailingStep
): TransactionClient =>
  new Proxy(tx, {
    get: (target, key) =>
      key === model
        ? new Proxy(delegateOf(target, model), {
            get: (delegate, name) =>
              name === operation
                ? async () => {
                    await beforeFailing(readRowIdsIn(target));
                    throw error;
                  }
                : Reflect.get(delegate, name),
          })
        : Reflect.get(target, key),
  });

/**
 * Run a write whose first transaction fails at one step. Every other step is
 * real, and so is the rollback: it is the database's own.
 */
export const withFailingTransactionStep = async <T>(
  step: FailingStep,
  write: () => Promise<T>
): Promise<T> => {
  const transaction = prisma.$transaction.bind(prisma);
  // Safe: the repositories only ever pass `$transaction` a function, and the
  // stand-in hands that function to the real one.
  const failing = vi
    .spyOn(prisma, '$transaction')
    .mockImplementationOnce(((run: (tx: TransactionClient) => Promise<unknown>) =>
      transaction((tx) => run(withFailingStep(tx, step)))) as typeof prisma.$transaction);
  try {
    return await write();
  } finally {
    failing.mockRestore();
  }
};

/** Close the library's connection. `setupTests.db.ts` calls it after each spec file. */
export const disconnectLibrary = (): Promise<void> => prisma.$disconnect();
