/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type {
  ArtistBioImageRecord,
  ArtistBioLinkRecord,
  ArtistLink,
  ArtistContactLink,
  ArtistMemberScalars,
  ArtistScalars,
} from '@/lib/types/domain/artist';
import type { BoardAttachmentRecord } from '@/lib/types/domain/board-attachment';
import type {
  BoardMemberRecord,
  BoardMessageRecord,
  BoardTopicRecord,
  BoardVoteRecord,
} from '@/lib/types/domain/board-records';
import type { FeaturedArtistScalars } from '@/lib/types/domain/featured-artist';
import type { ImageRecord } from '@/lib/types/domain/image';
import type { PlaylistItemRecord, PlaylistRecord } from '@/lib/types/domain/playlist';
import type { Producer } from '@/lib/types/domain/producer';
import type { PurchaseRecord } from '@/lib/types/domain/purchase';
import type {
  ArtistReleaseScalars,
  ReleaseDigitalFormatFileRecord,
  ReleaseDigitalFormatScalars,
  ReleaseScalars,
  ReleaseUrlRecord,
} from '@/lib/types/domain/release';
import type { UrlRecord } from '@/lib/types/domain/url';
import type { UserScalars } from '@/lib/types/domain/user';
import type { Video } from '@/lib/types/domain/video';
import type { VideoArtistRecord } from '@/lib/types/domain/video-artist';
import type {
  TourDateHeadlinerScalars,
  TourDateImageScalars,
  TourDateScalars,
  TourImageScalars,
  TourScalars,
  VenueScalars,
} from '@/lib/types/tours';

/**
 * `Artist.links` as a document may hold it: an older write can lack a section,
 * and a link's label or description is absent when there is none.
 */
export interface StoredArtistLinks {
  websites?: Array<Partial<ArtistLink>>;
  social?: Array<Partial<ArtistLink>>;
  contact?: Array<{ heading: string; links: Array<Partial<ArtistContactLink>> }>;
}

interface BannedIdentityRow {
  id: string;
  userId: string | null;
  email: string;
  fingerprintHash: string | null;
  bannedByAdminId: string;
  bannedAt: Date;
  unbannedAt: Date | null;
  reason: string | null;
}

interface BoardVoteRow extends BoardVoteRecord {
  id: string;
  topicId: string;
  userId: string;
  createdAt: Date;
}

interface DownloadEventRow {
  id: string;
  userId: string | null;
  visitorId: string | null;
  releaseId: string;
  formatType: string;
  success: boolean;
  errorCode: string | null;
  mode: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  downloadedAt: Date;
  createdAt: Date;
}

interface ReleaseDownloadRow {
  id: string;
  userId: string;
  releaseId: string;
  downloadCount: number;
  lastDownloadedAt: Date | null;
}

interface UserDownloadQuotaRow {
  id: string;
  userId: string | null;
  visitorId: string | null;
  uniqueReleaseIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

/** The stored fields of each model a contract spec seeds or reads, ids as hex strings. */
export interface StoredRows {
  artist: Omit<ArtistScalars, 'links'> & { links: StoredArtistLinks | null };
  artistBioImage: ArtistBioImageRecord;
  artistBioLink: ArtistBioLinkRecord;
  artistMember: ArtistMemberScalars;
  artistRelease: ArtistReleaseScalars;
  bannedIdentity: BannedIdentityRow;
  boardAttachment: BoardAttachmentRecord;
  boardMember: BoardMemberRecord;
  boardMessage: BoardMessageRecord;
  boardTopic: BoardTopicRecord;
  boardVote: BoardVoteRow;
  downloadEvent: DownloadEventRow;
  featuredArtist: FeaturedArtistScalars;
  image: ImageRecord;
  playlist: PlaylistRecord;
  playlistItem: PlaylistItemRecord;
  producer: Producer;
  release: ReleaseScalars;
  releaseDigitalFormat: ReleaseDigitalFormatScalars;
  releaseDigitalFormatFile: ReleaseDigitalFormatFileRecord;
  releaseDownload: ReleaseDownloadRow;
  releasePurchase: PurchaseRecord;
  releaseUrl: Omit<ReleaseUrlRecord, 'url'>;
  tour: TourScalars;
  tourDate: TourDateScalars;
  tourDateHeadliner: TourDateHeadlinerScalars;
  tourDateImage: TourDateImageScalars;
  tourImage: TourImageScalars;
  url: UrlRecord;
  user: UserScalars;
  userDownloadQuota: UserDownloadQuotaRow;
  venue: VenueScalars;
  video: Video;
  videoArtist: VideoArtistRecord;
}

/** A model the contract specs seed or read, by its Prisma client name. */
export type ContractModel = keyof StoredRows;
