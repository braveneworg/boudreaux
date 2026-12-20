/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { prisma } from '@/lib/prisma';

import { shapeOf, type RowMatch, type SeedRow } from './documents';
import { delegateOf, toWhere } from './library-delegate';

import type { ContractModel } from './stored-rows';
import type { Prisma } from '@prisma/client';

/**
 * This module and the `library-*` ones beside it are all the contract specs
 * have that knows which library the repositories use. The specs reach that
 * library through a repository; what no repository offers is here: running a
 * bare `where` fragment and writing a row of any model here, deleting one in
 * `library-deletes.ts`, and making a step of a transaction fail in
 * `library-transactions.ts`. Moving to another library (ADR-0036) rewrites
 * these files. A spec still changes where it writes a filter of its own
 * beside the repository's fragment, in that library's syntax. The steps a
 * spec fails are named in words of the specs' own (`StepOperation`).
 */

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

/** The name the library gives a model's id. */
const idFieldOf = (model: ContractModel): string => shapeOf(model).textId ?? 'id';

/** Store a row the way the repositories' own writes do, and answer its id. */
export const createThroughLibrary = async <M extends ContractModel>(
  model: M,
  row: SeedRow<M>
): Promise<string> =>
  String(Reflect.get(await delegateOf(prisma, model).create({ data: row }), idFieldOf(model)));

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

/** Close the library's connection. `setupTests.db.ts` calls it after each spec file. */
export const disconnectLibrary = (): Promise<void> => prisma.$disconnect();
