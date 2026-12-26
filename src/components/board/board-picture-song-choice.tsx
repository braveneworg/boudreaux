/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useId, useState } from 'react';

import { Music, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { usePlaylistMediaSearchQuery } from '@/hooks/queries/use-playlist-media-search-query';
import { useDebounce } from '@/hooks/use-debounce';
import { PLAYLIST_SEARCH_MIN_QUERY_LENGTH } from '@/lib/constants/playlists';
import type { PlaylistSearchResponse } from '@/lib/types/domain/playlist';

/** A song of the label's, as a picture names it. */
export interface BoardPictureSongChoiceValue {
  id: string;
  title: string;
}

interface FoundSong extends BoardPictureSongChoiceValue {
  artistName: string | null;
}

interface BoardPictureSongChoiceProps {
  song: BoardPictureSongChoiceValue | null;
  onSongChange: (song: BoardPictureSongChoiceValue | null) => void;
}

const SHOWN_AT_MOST = 6;

/** The songs a search found, once each: one song may be in more than one of its groups. */
const songsOf = (found: PlaylistSearchResponse | undefined): FoundSong[] => {
  const songs = new Map<string, FoundSong>();
  (found?.groups ?? [])
    .flatMap(({ items }) => items)
    .forEach(({ title, artistName, source }) => {
      if ('trackFileId' in source) {
        songs.set(source.trackFileId, { id: source.trackFileId, title, artistName });
      }
    });

  return [...songs.values()].slice(0, SHOWN_AT_MOST);
};

interface SongSearch {
  term: string;
  isPending: boolean;
  isError: boolean;
  /** How many songs it found. */
  found: number;
}

/** Where a search for a song stands, in words. */
const searchWords = ({ term, isPending, isError, found }: SongSearch): string => {
  if (isError) {
    return 'The songs could not be searched. Change what you typed to try again.';
  }
  if (isPending) {
    return 'Searching…';
  }

  return found === 0 ? `No songs match “${term}”.` : 'Pick the song to play under the picture.';
};

/**
 * The song a picture plays, picked from the label's own by a search. It is
 * optional: with none, the picture is only a picture.
 */
export const BoardPictureSongChoice = ({ song, onSongChange }: BoardPictureSongChoiceProps) => {
  const fieldId = useId();
  const [typed, setTyped] = useState('');
  const term = useDebounce(typed.trim(), 250);
  const isAsked = song === null && term.length >= PLAYLIST_SEARCH_MIN_QUERY_LENGTH;
  const { data, isPending, error } = usePlaylistMediaSearchQuery(term, { enabled: isAsked });
  const songs = isAsked ? songsOf(data) : [];

  if (song !== null) {
    return (
      <div>
        <p className="m-0 text-sm font-semibold">Song</p>
        <p className="mt-1.5 mb-0 flex h-10 items-center gap-2 bg-black pr-1 pl-3 text-sm font-semibold text-zinc-50">
          <Music aria-hidden="true" className="size-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate">{song.title}</span>
          <Button
            type="button"
            variant="ghost"
            aria-label={`Remove the song ${song.title}`}
            className="size-8 p-0 text-zinc-50 hover:bg-zinc-800 hover:text-zinc-50"
            onClick={() => onSongChange(null)}
          >
            <X aria-hidden="true" className="size-4" />
          </Button>
        </p>
      </div>
    );
  }

  return (
    <div>
      <label htmlFor={fieldId} className="text-sm font-semibold">
        Song <span className="font-normal text-zinc-700">(optional)</span>
      </label>
      <Input
        id={fieldId}
        type="search"
        autoComplete="off"
        placeholder="Search Fake Four songs"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        onKeyDown={(event) => {
          // Enter searches, which typing does already: it must not insert the picture.
          if (event.key === 'Enter') {
            event.preventDefault();
          }
        }}
        className="mt-1.5"
      />
      {songs.length > 0 && (
        <ul aria-label="Songs" className="m-0 list-none border-2 border-t-0 border-black p-0">
          {songs.map((found) => (
            <li key={found.id} className="border-t border-black/20 first:border-t-0">
              <button
                type="button"
                className="hover:bg-menu-item-yellow-100 focus-visible:bg-menu-item-yellow-100 flex min-h-10 w-full items-baseline gap-2 px-3 py-2 text-left text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-black"
                onClick={() => {
                  setTyped('');
                  onSongChange({ id: found.id, title: found.title });
                }}
              >
                <span className="min-w-0 truncate font-semibold">{found.title}</span>
                {found.artistName !== null && (
                  <span className="min-w-0 truncate text-zinc-700">{found.artistName}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="m-0 mt-1.5 text-[13px] text-zinc-700">
        {isAsked
          ? searchWords({ term, isPending, isError: error !== null, found: songs.length })
          : 'A slim player under the picture plays it.'}
      </p>
    </div>
  );
};
