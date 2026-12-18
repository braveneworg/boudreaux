/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { queryKeys } from './query-keys';

describe('queryKeys', () => {
  describe('banners', () => {
    it('should return all key', () => {
      expect(queryKeys.banners.all).toEqual(['banners']);
    });

    it('should return active key extending all', () => {
      const key = queryKeys.banners.active();
      expect(key).toEqual(['banners', 'active']);
      expect(key[0]).toBe(queryKeys.banners.all[0]);
    });
  });

  describe('releases', () => {
    it('should return all key', () => {
      expect(queryKeys.releases.all).toEqual(['releases']);
    });

    it('keys the newest published releases by take', () => {
      expect(queryKeys.releases.newestPublished(12)).toEqual(['releases', 'newestPublished', 12]);
    });

    it('should return detail key with id', () => {
      const key = queryKeys.releases.detail('r-123');
      expect(key).toEqual(['releases', 'detail', 'r-123']);
    });

    it('should return userStatus key with id', () => {
      const key = queryKeys.releases.userStatus('r-123');
      expect(key).toEqual(['releases', 'userStatus', 'r-123']);
    });

    it('should return digitalFormats key with id', () => {
      const key = queryKeys.releases.digitalFormats('r-123');
      expect(key).toEqual(['releases', 'digitalFormats', 'r-123']);
    });

    it('should return filteredList key with all params', () => {
      const key = queryKeys.releases.filteredList({
        search: 'test',
        artistIds: ['a-1', 'a-2'],
        take: 50,
      });
      expect(key).toEqual(['releases', 'filteredList', 'test', 'a-1,a-2', '50']);
    });

    it('should return filteredList key with empty defaults', () => {
      const key = queryKeys.releases.filteredList({});
      expect(key).toEqual(['releases', 'filteredList', '', '', '']);
    });

    it('should return freeDownloadStatus key with id', () => {
      const key = queryKeys.releases.freeDownloadStatus('r-123');
      expect(key).toEqual(['releases', 'freeDownloadStatus', 'r-123']);
    });
  });

  describe('artists', () => {
    it('should return all key', () => {
      expect(queryKeys.artists.all).toEqual(['artists']);
    });

    it('should return search key with query', () => {
      const key = queryKeys.artists.search('rock');
      expect(key).toEqual(['artists', 'search', 'rock']);
    });

    it('keys the public listing by sort and normalized search', () => {
      const key = queryKeys.artists.publishedInfinite('newest', '  Punk ');
      expect(key).toEqual(['artists', 'publishedInfinite', 'newest', 'punk']);
    });

    it('defaults the public listing to an empty search', () => {
      const key = queryKeys.artists.publishedInfinite('alpha');
      expect(key).toEqual(['artists', 'publishedInfinite', 'alpha', '']);
    });

    it('should return filteredList key with params', () => {
      const key = queryKeys.artists.filteredList({ search: 'jazz', take: 5 });
      expect(key).toEqual(['artists', 'filteredList', 'jazz', '5']);
    });

    it('should return filteredList key with empty defaults', () => {
      const key = queryKeys.artists.filteredList({});
      expect(key).toEqual(['artists', 'filteredList', '', '']);
    });

    describe('nameLookup', () => {
      it('returns a key rooted in artists.all with nameLookup discriminator', () => {
        const key = queryKeys.artists.nameLookup(['Ceschi', 'Sole']);
        expect(key[0]).toBe('artists');
        expect(key[1]).toBe('nameLookup');
      });

      it('lowercases and trims each name entry in the key', () => {
        const key = queryKeys.artists.nameLookup(['  Ceschi  ', 'SOLE']);
        expect(key).toEqual(['artists', 'nameLookup', 'ceschi', 'sole']);
      });

      it('produces different keys for different name sets', () => {
        const key1 = queryKeys.artists.nameLookup(['Ceschi']);
        const key2 = queryKeys.artists.nameLookup(['Sole']);
        expect(key1).not.toEqual(key2);
      });
    });
  });

  describe('featuredArtists', () => {
    it('should return all key', () => {
      expect(queryKeys.featuredArtists.all).toEqual(['featuredArtists']);
    });

    it('should return list key extending all', () => {
      const listKey = queryKeys.featuredArtists.list();
      expect(listKey).toEqual(['featuredArtists', 'list']);
      expect(listKey[0]).toBe(queryKeys.featuredArtists.all[0]);
    });

    it('should return active key extending all', () => {
      const key = queryKeys.featuredArtists.active();
      expect(key).toEqual(['featuredArtists', 'active']);
    });
  });

  describe('collection', () => {
    it('should return all key', () => {
      expect(queryKeys.collection.all).toEqual(['collection']);
    });

    it('should return list key extending all', () => {
      const key = queryKeys.collection.list();
      expect(key).toEqual(['collection', 'list']);
      expect(key[0]).toBe(queryKeys.collection.all[0]);
    });
  });

  describe('tours', () => {
    it('should return all key', () => {
      expect(queryKeys.tours.all).toEqual(['tours']);
    });

    it('should return detail key with id', () => {
      const key = queryKeys.tours.detail('t-456');
      expect(key).toEqual(['tours', 'detail', 't-456']);
    });

    it('should return dates key with tourId', () => {
      const key = queryKeys.tours.dates('t-789');
      expect(key).toEqual(['tours', 'dates', 't-789']);
    });
  });

  describe('purchaseStatus', () => {
    it('should return bySession key with parameters', () => {
      const key = queryKeys.purchaseStatus.bySession('release-123', 'session-456');
      expect(key).toEqual(['purchaseStatus', 'release-123', 'session-456']);
    });

    it('should return different keys for different parameters', () => {
      const key1 = queryKeys.purchaseStatus.bySession('release-1', 'session-1');
      const key2 = queryKeys.purchaseStatus.bySession('release-2', 'session-2');
      expect(key1).not.toEqual(key2);
    });
  });

  describe('notifications', () => {
    it('should return all key', () => {
      expect(queryKeys.notifications.all).toEqual(['notifications']);
    });

    it('should return search key with query', () => {
      const key = queryKeys.notifications.search('test');
      expect(key).toEqual(['notifications', 'search', 'test']);
    });
  });

  describe('cdn', () => {
    it('should return all key', () => {
      expect(queryKeys.cdn.all).toEqual(['cdn']);
    });

    it('should return status key', () => {
      const key = queryKeys.cdn.status();
      expect(key).toEqual(['cdn', 'status']);
    });
  });

  describe('downloadAnalytics', () => {
    it('should return all key', () => {
      expect(queryKeys.downloadAnalytics.all).toEqual(['downloadAnalytics']);
    });

    it('should return byRelease key', () => {
      const key = queryKeys.downloadAnalytics.byRelease('r-123', '30d');
      expect(key).toEqual(['downloadAnalytics', 'r-123', '30d']);
    });
  });

  describe('health', () => {
    it('should return all key', () => {
      expect(queryKeys.health.all).toEqual(['health']);
    });

    it('should return status key', () => {
      const key = queryKeys.health.status();
      expect(key).toEqual(['health', 'status']);
    });
  });

  describe('venues', () => {
    it('should return all key', () => {
      expect(queryKeys.venues.all).toEqual(['venues']);
    });

    it('should return search key with query', () => {
      const key = queryKeys.venues.search('madison');
      expect(key).toEqual(['venues', 'search', 'madison']);
    });

    it('should return detail key with id', () => {
      const key = queryKeys.venues.detail('v-123');
      expect(key).toEqual(['venues', 'detail', 'v-123']);
    });
  });

  describe('chat', () => {
    it('should return all key', () => {
      expect(queryKeys.chat.all).toEqual(['chat']);
    });

    it('should return messages key extending all', () => {
      const key = queryKeys.chat.messages();
      expect(key).toEqual(['chat', 'messages']);
    });

    it('should return pinned key extending all', () => {
      const key = queryKeys.chat.pinned();
      expect(key).toEqual(['chat', 'pinned']);
    });

    it('should return adminUsers key with page, perPage and sort params', () => {
      const key = queryKeys.chat.adminUsers({
        page: 2,
        perPage: 50,
        sortBy: 'createdAt',
        sortDirection: 'desc',
      });
      expect(key).toEqual(['chat', 'adminUsers', 2, 50, 'createdAt', 'desc']);
    });

    it('should return mentionSearch key with query', () => {
      const key = queryKeys.chat.mentionSearch('ali');
      expect(key).toEqual(['chat', 'mentionSearch', 'ali']);
    });

    it('should return me key extending all', () => {
      const key = queryKeys.chat.me();
      expect(key).toEqual(['chat', 'me']);
    });

    it('should return userMessages key with userId', () => {
      const key = queryKeys.chat.userMessages('u-123');
      expect(key).toEqual(['chat', 'userMessages', 'u-123']);
    });
  });

  describe('videos', () => {
    it('should return all key', () => {
      expect(queryKeys.videos.all).toEqual(['videos']);
    });

    it('should return publishedInfinite key with sort and normalized search', () => {
      expect(queryKeys.videos.publishedInfinite('asc', '  Rock  ')).toEqual([
        'videos',
        'publishedInfinite',
        'asc',
        'rock',
        '',
      ]);
    });

    it('should default the publishedInfinite search and artist segments to empty', () => {
      expect(queryKeys.videos.publishedInfinite('desc')).toEqual([
        'videos',
        'publishedInfinite',
        'desc',
        '',
        '',
      ]);
    });

    // A slug is matched as stored, so its case is kept; only the edges are trimmed.
    it('should key publishedInfinite by the trimmed artist slug, case kept', () => {
      expect(queryKeys.videos.publishedInfinite('desc', '', ' Marguerite-Ash ')).toEqual([
        'videos',
        'publishedInfinite',
        'desc',
        '',
        'Marguerite-Ash',
      ]);
    });

    it('should return detail key with id', () => {
      const key = queryKeys.videos.detail('v-123');
      expect(key).toEqual(['videos', 'detail', 'v-123']);
    });

    it('should return enrichment key with id', () => {
      const key = queryKeys.videos.enrichment('v-123');
      expect(key).toEqual(['videos', 'enrichment', 'v-123']);
    });

    it('should return probePrefill key with s3Key and videoId extending videos.all', () => {
      const key = queryKeys.videos.probePrefill('videos/clip.mp4', 'v-1');
      expect(key).toEqual(['videos', 'probePrefill', 'videos/clip.mp4', 'v-1']);
      expect(key[0]).toBe(queryKeys.videos.all[0]);
    });

    it('should return different probePrefill keys for different s3Keys', () => {
      const key1 = queryKeys.videos.probePrefill('videos/a.mp4', 'v-1');
      const key2 = queryKeys.videos.probePrefill('videos/b.mp4', 'v-1');
      expect(key1).not.toEqual(key2);
    });

    it('should return different probePrefill keys for different videoIds', () => {
      const key1 = queryKeys.videos.probePrefill('videos/clip.mp4', 'v-1');
      const key2 = queryKeys.videos.probePrefill('videos/clip.mp4', 'v-2');
      expect(key1).not.toEqual(key2);
    });
  });

  describe('playlists', () => {
    it('should return all key', () => {
      expect(queryKeys.playlists.all).toEqual(['playlists']);
    });

    it('should return mine key extending all', () => {
      const key = queryKeys.playlists.mine();
      expect(key).toEqual(['playlists', 'mine']);
      expect(key[0]).toBe(queryKeys.playlists.all[0]);
    });

    it('should return detail key with id', () => {
      const key = queryKeys.playlists.detail('pl-123');
      expect(key).toEqual(['playlists', 'detail', 'pl-123']);
    });

    it('should return mediaSearch key with normalized query', () => {
      const key = queryKeys.playlists.mediaSearch('  Rock  ');
      expect(key).toEqual(['playlists', 'mediaSearch', 'rock']);
    });

    it('should return different mediaSearch keys for different queries', () => {
      const key1 = queryKeys.playlists.mediaSearch('rock');
      const key2 = queryKeys.playlists.mediaSearch('jazz');
      expect(key1).not.toEqual(key2);
    });
  });

  describe('linkPreview', () => {
    it('should return linkPreview key with url', () => {
      const key = queryKeys.linkPreview('https://example.com');
      expect(key).toEqual(['linkPreview', 'https://example.com']);
    });

    it('should return different keys for different urls', () => {
      const key1 = queryKeys.linkPreview('https://example.com');
      const key2 = queryKeys.linkPreview('https://example.org');
      expect(key1).not.toEqual(key2);
    });
  });

  describe('infinite-scroll keys', () => {
    it('normalizes the published-releases infinite key search term, with no artist', () => {
      expect(queryKeys.releases.publishedInfinite('  Rock  ')).toEqual([
        'releases',
        'publishedInfinite',
        'rock',
        '',
      ]);
    });

    it('keys the published-releases infinite listing by the trimmed artist slug', () => {
      expect(queryKeys.releases.publishedInfinite('', '  e2e-artist ')).toEqual([
        'releases',
        'publishedInfinite',
        '',
        'e2e-artist',
      ]);
    });

    it('includes search and filter flags in the admin releases infinite key', () => {
      expect(
        queryKeys.releases.adminInfinite({ search: 'Doe', published: true, deleted: false })
      ).toEqual(['releases', 'adminInfinite', 'doe', true, false, false]);
    });

    it('keys the admin releases listing of releases without a byline apart', () => {
      expect(
        queryKeys.releases.adminInfinite({
          search: '',
          published: true,
          deleted: false,
          withoutByline: true,
        })
      ).toEqual(['releases', 'adminInfinite', '', true, false, true]);
    });

    it('includes search and filter flags in the admin artists infinite key', () => {
      expect(
        queryKeys.artists.adminInfinite({ search: 'X', published: null, deleted: true })
      ).toEqual(['artists', 'adminInfinite', 'x', null, true]);
    });

    it('includes search and filter flags in the admin featured-artists infinite key', () => {
      expect(
        queryKeys.featuredArtists.adminInfinite({ search: '', published: false, deleted: false })
      ).toEqual(['featuredArtists', 'adminInfinite', '', false, false]);
    });

    it('normalizes the tours infinite key search term', () => {
      expect(queryKeys.tours.infinite('Summer')).toEqual(['tours', 'infinite', 'summer']);
    });

    it('builds the reported-users infinite key with window and search', () => {
      expect(queryKeys.chat.reportedUsersInfinite({ windowDays: 30, search: 'Spammer' })).toEqual([
        'chat',
        'reportedUsersInfinite',
        30,
        'spammer',
      ]);
      expect(queryKeys.chat.reportedUsersInfinite({ windowDays: null })).toEqual([
        'chat',
        'reportedUsersInfinite',
        'all',
        '',
      ]);
    });
  });
  describe('abuseReports', () => {
    it('keys the reported users by their search, case and outer spaces ignored', () => {
      expect(queryKeys.abuseReports.reportedUsers('  Spammer ')).toEqual([
        'abuseReports',
        'reportedUsers',
        'spammer',
      ]);
    });

    it('keys the unsearched list under an empty search', () => {
      expect(queryKeys.abuseReports.reportedUsers()).toEqual(['abuseReports', 'reportedUsers', '']);
    });
  });
});
