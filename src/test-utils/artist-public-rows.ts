/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The fake models the public artist reads use, for their unit specs: the
 * artist admin fakes, plus the release graph's images, formats and tracks
 * and the videos.
 */

import { Types } from 'mongoose';

import {
  artists,
  bioImages,
  credits,
  members,
  releases,
  releaseUrls,
  urls,
  videoCredits,
} from './artist-admin-rows';
import { fakeModel, fakeQuery, useFakeModels } from './fake-data-model';

export { artists, bioImages, credits, members, releases, releaseUrls, urls, videoCredits };

export const images = fakeModel();
export const formats = fakeModel();
export const tracks = fakeModel();
export const videos = fakeModel();

/** A stored id: the same `n` always gives the same id. */
export const oid = (n: number): Types.ObjectId =>
  new Types.ObjectId(n.toString(16).padStart(24, '0'));

/** The text of {@link oid}. */
export const idOf = (n: number): string => oid(n).toHexString();

/**
 * Install the fakes, every read answering nothing until a case says
 * otherwise.
 */
export const usePublicArtistFakes = (): void => {
  const fakes = {
    artist: artists,
    artistBioImage: bioImages,
    artistMember: members,
    artistRelease: credits,
    release: releases,
    releaseUrl: releaseUrls,
    url: urls,
    image: images,
    releaseDigitalFormat: formats,
    releaseDigitalFormatFile: tracks,
    video: videos,
    videoArtist: videoCredits,
  };
  useFakeModels(fakes);
  for (const model of Object.values(fakes)) {
    model.find.mockImplementation(() => fakeQuery([]));
    model.findOne.mockImplementation(() => fakeQuery(null));
    model.distinct.mockImplementation(() => fakeQuery([]));
    model.aggregate.mockImplementation(() => fakeQuery([]));
  }
};

/** Have `model`'s reads answer `rows`, once for each read, in order. */
export const answers = (model: typeof artists, ...reads: unknown[][]): void => {
  for (const rows of reads) model.find.mockReturnValueOnce(fakeQuery(rows));
};
