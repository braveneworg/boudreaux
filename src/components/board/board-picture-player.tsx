/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useEffect, useId, useRef, useState } from 'react';

import { Pause, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { claimPlayback, releasePlayback } from '@/components/ui/playback-session';
import type { BoardPictureSongView } from '@/lib/types/domain/board-picture';

interface BoardPicturePlayerProps {
  song: BoardPictureSongView;
}

/** How far an arrow key moves through the song. */
const STEP_SECONDS = 5;

/** "1:05". */
const clock = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

const nameOf = ({ title, artistName }: BoardPictureSongView): string =>
  artistName === null ? title : `${title} by ${artistName}`;

/**
 * The slim player under a picture: play, the song's name, and a line that
 * fills as it plays and can be moved along. The song is not loaded until it
 * is asked for, since a topic may hold many. Playing it pauses whatever else
 * the site is playing, and anything else that plays pauses it.
 */
export const BoardPicturePlayer = ({ song }: BoardPicturePlayerProps) => {
  const audio = useRef<HTMLAudioElement>(null);
  const claimId = useId();
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const [position, setPosition] = useState(0);
  const [length, setLength] = useState(0);
  const { title, artistName, url } = song;

  useEffect(() => () => releasePlayback(claimId), [claimId]);

  const toggle = async (): Promise<void> => {
    const element = audio.current;
    if (element === null) {
      return;
    }

    if (!element.paused) {
      element.pause();
      return;
    }

    setHasFailed(false);
    try {
      await element.play();
    } catch (failure) {
      // A pause before it began is no failure of the song's.
      setHasFailed(!(failure instanceof DOMException && failure.name === 'AbortError'));
    }
  };

  return (
    // No width of its own: a long name never makes the picture wider.
    <figcaption className="flex h-11 w-0 min-w-full items-center gap-2 border-t-2 border-black bg-black pr-3 text-zinc-50">
      <audio
        ref={audio}
        src={url}
        preload="none"
        onPlay={() => {
          claimPlayback(claimId, () => audio.current?.pause());
          setIsPlaying(true);
        }}
        onPause={() => {
          releasePlayback(claimId);
          setIsPlaying(false);
        }}
        onEnded={() => setPosition(0)}
        onTimeUpdate={({ currentTarget }) => setPosition(currentTarget.currentTime)}
        onDurationChange={({ currentTarget }) =>
          setLength(Number.isFinite(currentTarget.duration) ? currentTarget.duration : 0)
        }
      />
      <Button
        type="button"
        variant="ghost"
        aria-label={`${isPlaying ? 'Pause' : 'Play'} ${nameOf(song)}`}
        className="hover:text-menu-item-yellow-300 h-full w-10 shrink-0 p-0 text-zinc-50 hover:bg-transparent focus-visible:-outline-offset-4 focus-visible:outline-zinc-50"
        onClick={() => void toggle()}
      >
        {isPlaying ? (
          <Pause aria-hidden="true" className="size-4 fill-current" />
        ) : (
          <Play aria-hidden="true" className="size-4 fill-current" />
        )}
      </Button>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] leading-tight">
          {hasFailed ? (
            <span role="alert">This song did not play.</span>
          ) : (
            <>
              <span className="font-semibold">{title}</span>
              {artistName !== null && <span className="text-zinc-300"> {artistName}</span>}
            </>
          )}
        </span>
        <input
          type="range"
          aria-label={`Position in ${title}`}
          aria-valuetext={`${clock(position)} of ${clock(length)}`}
          min={0}
          max={length}
          step={STEP_SECONDS}
          value={position}
          disabled={length === 0}
          onChange={({ currentTarget }) => {
            if (audio.current !== null) {
              audio.current.currentTime = Number(currentTarget.value);
              setPosition(Number(currentTarget.value));
            }
          }}
          className="accent-menu-item-yellow-300 mt-1 block h-1 w-full cursor-pointer disabled:cursor-default disabled:opacity-40"
        />
      </span>
    </figcaption>
  );
};
