/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Centralized TanStack Query key constants.
 * Using a factory pattern ensures consistent, type-safe keys across the app.
 */
export const queryKeys = {
  banners: {
    all: ['banners'] as const,
    active: () => [...queryKeys.banners.all, 'active'] as const,
  },
  releases: {
    all: ['releases'] as const,
    /** The public listing, by normalised search and the `?artist=` slug filter. */
    publishedInfinite: (search: string, artist = '') =>
      [
        ...queryKeys.releases.all,
        'publishedInfinite',
        search.trim().toLowerCase(),
        artist.trim(),
      ] as const,
    /** The first `take` published releases, newest first (the home grid's fallback). */
    newestPublished: (take: number) =>
      [...queryKeys.releases.all, 'newestPublished', take] as const,
    adminInfinite: (params: {
      search: string;
      published: boolean | null;
      deleted: boolean;
      withoutByline?: boolean;
    }) =>
      [
        ...queryKeys.releases.all,
        'adminInfinite',
        params.search.trim().toLowerCase(),
        params.published,
        params.deleted,
        params.withoutByline ?? false,
      ] as const,
    detail: (id: string) => [...queryKeys.releases.all, 'detail', id] as const,
    adminDetail: (id: string) => [...queryKeys.releases.all, 'adminDetail', id] as const,
    /** Blurb web synthesis keyed by normalised title + artist + grounding context. */
    descriptionLookup: (
      title: string,
      artist: string,
      context: {
        releasedOn?: string;
        catalogNumber?: string;
        formats?: string[];
        labelNotes?: string;
      } = {}
    ) =>
      [
        ...queryKeys.releases.all,
        'descriptionLookup',
        title.trim().toLowerCase(),
        artist.trim().toLowerCase(),
        context.releasedOn ?? '',
        context.catalogNumber ?? '',
        (context.formats ?? []).join(','),
        context.labelNotes?.trim() ?? '',
      ] as const,
    userStatus: (id: string) => [...queryKeys.releases.all, 'userStatus', id] as const,
    /** A release's credits awaiting confirmation and staying hidden (ADR-0015). */
    credits: (id: string) => [...queryKeys.releases.all, 'credits', id] as const,
    digitalFormats: (id: string) => [...queryKeys.releases.all, 'digitalFormats', id] as const,
    digitalFormat: (id: string, formatType: string) =>
      [...queryKeys.releases.all, 'digitalFormat', id, formatType] as const,
    freeDownloadStatus: (id: string) =>
      [...queryKeys.releases.all, 'freeDownloadStatus', id] as const,
    filteredList: (params: { search?: string; artistIds?: string[]; take?: number }) =>
      [
        ...queryKeys.releases.all,
        'filteredList',
        params.search ?? '',
        [...(params.artistIds ?? [])].sort().join(','),
        String(params.take ?? ''),
      ] as const,
  },
  producers: {
    all: ['producers'] as const,
    search: (query: string) =>
      [...queryKeys.producers.all, 'search', query.trim().toLowerCase()] as const,
  },
  videos: {
    all: ['videos'] as const,
    /** The public listing, by sort, normalised search and the `?artist=` slug filter. */
    publishedInfinite: (sort: 'asc' | 'desc', search = '', artist = '') =>
      [
        ...queryKeys.videos.all,
        'publishedInfinite',
        sort,
        search.trim().toLowerCase(),
        artist.trim(),
      ] as const,
    adminInfinite: (params: {
      search: string;
      published: boolean | null;
      archived: boolean;
      sort: 'asc' | 'desc';
    }) =>
      [
        ...queryKeys.videos.all,
        'adminInfinite',
        params.search.trim().toLowerCase(),
        params.published,
        params.archived,
        params.sort,
      ] as const,
    detail: (id: string) => [...queryKeys.videos.all, 'detail', id] as const,
    /** Enrichment status poll — its own key so applies never reset `videos.detail`. */
    enrichment: (id: string) => [...queryKeys.videos.all, 'enrichment', id] as const,
    /** ffprobe prefill — keyed by s3Key + videoId; same pair never re-probes (staleTime: Infinity). */
    probePrefill: (s3Key: string, videoId: string) =>
      [...queryKeys.videos.all, 'probePrefill', s3Key, videoId] as const,
    /** Producers linked to a video — used to prefill the producer pills in edit mode. */
    producers: (id: string) => [...queryKeys.videos.all, 'producers', id] as const,
    /** Release-date web lookup keyed by normalised title + optional artist. */
    releaseDateLookup: (title: string, artist: string) =>
      [
        ...queryKeys.videos.all,
        'releaseDateLookup',
        title.trim().toLowerCase(),
        artist.trim().toLowerCase(),
      ] as const,
  },
  artists: {
    all: ['artists'] as const,
    adminInfinite: (params: { search: string; published: boolean | null; deleted: boolean }) =>
      [
        ...queryKeys.artists.all,
        'adminInfinite',
        params.search.trim().toLowerCase(),
        params.published,
        params.deleted,
      ] as const,
    /** The credit confirmation for artists a release is about to credit; order-free. */
    credits: (artistIds: string[]) =>
      [...queryKeys.artists.all, 'credits', [...artistIds].sort().join(',')] as const,
    /** The public work that carries an artist's name (`usePublishedWorkQuery`). */
    publishedWork: (artistId: string) =>
      [...queryKeys.artists.all, 'publishedWork', artistId] as const,
    detail: (id: string) => [...queryKeys.artists.all, 'detail', id] as const,
    bioGeneration: (artistId: string) =>
      [...queryKeys.artists.all, 'bioGeneration', artistId] as const,
    /** An artist's bio image pool in picker order (`useArtistBioImagesQuery`). */
    bioImages: (artistId: string) => [...queryKeys.artists.all, 'bioImages', artistId] as const,
    /** An artist's image-source links + images-from-links job status (`useArtistImageLinksQuery`). */
    imageLinks: (artistId: string) => [...queryKeys.artists.all, 'imageLinks', artistId] as const,
    /** Home-page artist typeahead (`useArtistNavSearchQuery`). */
    search: (query: string) => [...queryKeys.artists.all, 'search', query] as const,
    /**
     * Public artists index — one shared infinite query feeds the grid and the
     * search dropdown. Sort and search are both key segments, so changing
     * either starts pagination over.
     */
    publishedInfinite: (sort: 'alpha' | 'newest', search = '') =>
      [...queryKeys.artists.all, 'publishedInfinite', sort, search.trim().toLowerCase()] as const,
    filteredList: (params: { search?: string; take?: number }) =>
      [
        ...queryKeys.artists.all,
        'filteredList',
        params.search ?? '',
        String(params.take ?? ''),
      ] as const,
    /** Genre/tag suggestions for the admin form's pill editors (`useArtistVocabularyQuery`). */
    vocabulary: (field: 'genres' | 'tags', query: string) =>
      [...queryKeys.artists.all, 'vocabulary', field, query.trim().toLowerCase()] as const,
    nameLookup: (names: string[]) =>
      [
        ...queryKeys.artists.all,
        'nameLookup',
        ...names.map((n) => n.trim().toLowerCase()),
      ] as const,
  },
  featuredArtists: {
    all: ['featuredArtists'] as const,
    list: () => [...queryKeys.featuredArtists.all, 'list'] as const,
    adminInfinite: (params: { search: string; published: boolean | null; deleted: boolean }) =>
      [
        ...queryKeys.featuredArtists.all,
        'adminInfinite',
        params.search.trim().toLowerCase(),
        params.published,
        params.deleted,
      ] as const,
    active: () => [...queryKeys.featuredArtists.all, 'active'] as const,
    detail: (id: string) => [...queryKeys.featuredArtists.all, 'detail', id] as const,
  },
  collection: {
    all: ['collection'] as const,
    list: () => [...queryKeys.collection.all, 'list'] as const,
  },
  tours: {
    all: ['tours'] as const,
    infinite: (search: string) =>
      [...queryKeys.tours.all, 'infinite', search.trim().toLowerCase()] as const,
    detail: (id: string) => [...queryKeys.tours.all, 'detail', id] as const,
    /** The unfiltered tour an admin edits; kept apart from the public `detail`. */
    adminDetail: (id: string) => [...queryKeys.tours.all, 'adminDetail', id] as const,
    dates: (tourId: string) => [...queryKeys.tours.all, 'dates', tourId] as const,
    images: (tourId: string) => [...queryKeys.tours.all, 'images', tourId] as const,
    dateImages: (tourId: string, tourDateId: string) =>
      [...queryKeys.tours.all, 'dateImages', tourId, tourDateId] as const,
  },
  submissions: {
    all: ['submissions'] as const,
    /** A submission's attachments, polled while any is still processing. */
    attachments: (id: string) => [...queryKeys.submissions.all, 'attachments', id] as const,
    /** One submission as its reader may see it: what the submission modal shows. */
    detail: (id: string) => [...queryKeys.submissions.all, 'detail', id] as const,
    /** The community page's full list, by the `?user=` username it is narrowed to. */
    listedInfinite: (user = '') =>
      [...queryKeys.submissions.all, 'listedInfinite', user.trim()] as const,
    /** The community page's search, by normalised term. */
    search: (term: string) =>
      [...queryKeys.submissions.all, 'search', term.trim().toLowerCase()] as const,
  },
  /** The users reported for abuse, as the admins' list shows them. */
  abuseReports: {
    /** The root: invalidate it after a reported user's standing changes. */
    all: ['abuseReports'] as const,
    /** One search of the reported users, every page of it. */
    reportedUsers: (search = '') =>
      [...queryKeys.abuseReports.all, 'reportedUsers', search.trim().toLowerCase()] as const,
  },
  board: {
    /** The root of every board key: invalidate it to refresh the whole board. */
    all: ['board'] as const,
    /** Who is looking, and the counts their page shows. */
    viewer: () => [...queryKeys.board.all, 'viewer'] as const,
    /** Every topic list, whatever its order and search. */
    topicLists: () => [...queryKeys.board.all, 'topics'] as const,
    /** One topic list, by its order and normalised search. */
    topics: (sort: string, search = '') =>
      [...queryKeys.board.topicLists(), sort, search.trim().toLowerCase()] as const,
    /** An open topic's header. */
    topic: (id: string) => [...queryKeys.board.all, 'topic', id] as const,
    /** A topic's messages, a page at a time. */
    messages: (topicId: string) => [...queryKeys.board.all, 'messages', topicId] as const,
    /** The replies under one message. */
    replies: (messageId: string) => [...queryKeys.board.all, 'replies', messageId] as const,
    /** The message search, by normalised term. */
    messageSearch: (term: string) =>
      [...queryKeys.board.all, 'messageSearch', term.trim().toLowerCase()] as const,
    /** The announcements, with which are unread to the viewer. */
    announcements: () => [...queryKeys.board.all, 'announcements'] as const,
    /** A moderator's queue of messages awaiting approval. */
    held: () => [...queryKeys.board.all, 'held'] as const,
  },
  playlists: {
    all: ['playlists'] as const,
    mine: () => [...queryKeys.playlists.all, 'mine'] as const,
    detail: (id: string) => [...queryKeys.playlists.all, 'detail', id] as const,
    mediaSearch: (q: string) =>
      [...queryKeys.playlists.all, 'mediaSearch', q.trim().toLowerCase()] as const,
  },
  purchaseStatus: {
    bySession: (releaseId: string, sessionId: string) =>
      ['purchaseStatus', releaseId, sessionId] as const,
  },
  notifications: {
    all: ['notifications'] as const,
    search: (query: string) => [...queryKeys.notifications.all, 'search', query] as const,
  },
  cdn: {
    all: ['cdn'] as const,
    status: () => [...queryKeys.cdn.all, 'status'] as const,
  },
  downloadAnalytics: {
    all: ['downloadAnalytics'] as const,
    byRelease: (releaseId: string, dateRange: string) =>
      [...queryKeys.downloadAnalytics.all, releaseId, dateRange] as const,
  },
  health: {
    all: ['health'] as const,
    status: () => [...queryKeys.health.all, 'status'] as const,
  },
  signupStatus: {
    all: ['signupStatus'] as const,
    status: () => [...queryKeys.signupStatus.all, 'status'] as const,
  },
  venues: {
    all: ['venues'] as const,
    search: (query: string) => [...queryKeys.venues.all, 'search', query] as const,
    detail: (id: string) => [...queryKeys.venues.all, 'detail', id] as const,
  },
  chat: {
    all: ['chat'] as const,
    messages: () => [...queryKeys.chat.all, 'messages'] as const,
    pinned: () => [...queryKeys.chat.all, 'pinned'] as const,
    adminUsers: (params: {
      page: number;
      perPage: number;
      sortBy: string;
      sortDirection: string;
    }) =>
      [
        ...queryKeys.chat.all,
        'adminUsers',
        params.page,
        params.perPage,
        params.sortBy,
        params.sortDirection,
      ] as const,
    mentionSearch: (query: string) => [...queryKeys.chat.all, 'mentionSearch', query] as const,
    me: () => [...queryKeys.chat.all, 'me'] as const,
    reportedUsersInfinite: (params: { windowDays: number | null; search?: string }) =>
      [
        ...queryKeys.chat.all,
        'reportedUsersInfinite',
        params.windowDays ?? 'all',
        params.search?.trim().toLowerCase() ?? '',
      ] as const,
    userMessages: (userId: string) => [...queryKeys.chat.all, 'userMessages', userId] as const,
  },
  /** Unfurl preview for a single external bio link, keyed by the requested URL. */
  linkPreview: (url: string) => ['linkPreview', url] as const,
} as const;
