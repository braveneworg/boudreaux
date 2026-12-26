/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useId, useState } from 'react';

import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useBoardDraftAttachmentQuery } from '@/hooks/queries/use-board-draft-attachment-query';
import { BOARD_PICTURE_ALT_MAX } from '@/lib/constants/board-pictures';
import type { BoardPictureWrap } from '@/lib/constants/board-pictures';

import { BoardPicturePicker } from './board-picture-picker';
import { BoardPictureSongChoice } from './board-picture-song-choice';
import { BoardPictureWrapChoice } from './board-picture-wrap-choice';
import { useBoardPictureUpload } from './use-board-picture-upload';

import type { BoardPictureNodeAttributes } from './board-picture-extension';
import type { BoardPictureSongChoiceValue } from './board-picture-song-choice';
import type { BoardPictureInHand } from './use-board-picture-upload';

interface BoardPictureFormProps {
  onCancel: () => void;
  onInsert: (picture: BoardPictureNodeAttributes) => void;
}

/** Where the picture in hand stands, in words. */
const stageWords = ({ stage, fraction }: BoardPictureInHand): string => {
  switch (stage) {
    case 'sending':
      return `Uploading: ${Math.round(fraction * 100)}%`;
    case 'processing':
      return 'Getting it ready. This takes a few seconds.';
    case 'ready':
      return 'Ready to insert.';
    case 'failed':
      return 'It could not be used.';
  }
};

/** The picture in hand: how it looks, where it stands, and the way to pick another. */
const InHand = ({ picture, onClear }: { picture: BoardPictureInHand; onClear: () => void }) => (
  <div className="flex items-center gap-4 border-2 border-black bg-zinc-50 p-2.5">
    {/* The file itself, straight from the browser: there is nothing to optimize. */}
    <img src={picture.previewUrl} alt="" className="size-20 shrink-0 bg-zinc-200 object-contain" />
    <div className="min-w-0 flex-1 text-sm">
      <p className="m-0 truncate font-semibold">{picture.file.name}</p>
      <p role="status" className="m-0 mt-0.5 text-zinc-700">
        {stageWords(picture)}
      </p>
      <Button
        type="button"
        variant="ghost"
        className="mt-1.5 h-8 border-2 border-black bg-zinc-50 px-3 text-sm font-semibold hover:bg-zinc-200"
        onClick={onClear}
      >
        Choose another
      </Button>
    </div>
  </div>
);

/**
 * What the picture dialog asks. The picture starts uploading as soon as it
 * is picked, and the rest can be filled in meanwhile; it is inserted once
 * the board has it ready to show.
 */
export const BoardPictureForm = ({ onCancel, onInsert }: BoardPictureFormProps) => {
  const altId = useId();
  const { data: draftState } = useBoardDraftAttachmentQuery();
  const { picture, error, upload, clear } = useBoardPictureUpload();
  const [alt, setAlt] = useState('');
  const [wrap, setWrap] = useState<BoardPictureWrap>('left');
  const [song, setSong] = useState<BoardPictureSongChoiceValue | null>(null);
  const readyId = picture?.stage === 'ready' ? picture.pictureId : null;

  return (
    <div className="min-w-0 space-y-4">
      {picture === null ? (
        <BoardPicturePicker
          needsAgreement={draftState && !draftState.agreed}
          onPick={(file, acceptAgreement) => void upload(file, acceptAgreement)}
        />
      ) : (
        <InHand picture={picture} onClear={clear} />
      )}
      {error !== null && (
        <p role="alert" className="m-0 text-sm font-semibold">
          {error}
        </p>
      )}
      <div>
        <label htmlFor={altId} className="text-sm font-semibold">
          What it shows
        </label>
        <Input
          id={altId}
          value={alt}
          maxLength={BOARD_PICTURE_ALT_MAX}
          autoComplete="off"
          aria-describedby={`${altId}-help`}
          onChange={(event) => setAlt(event.target.value)}
          className="mt-1.5"
        />
        <p id={`${altId}-help`} className="m-0 mt-1.5 text-[13px] text-zinc-700">
          Read aloud to people who can’t see the picture.
        </p>
      </div>
      <div>
        <p className="m-0 mb-1.5 text-sm font-semibold">How the text runs round it</p>
        <BoardPictureWrapChoice wrap={wrap} onWrapChange={setWrap} />
      </div>
      <BoardPictureSongChoice song={song} onSongChange={setSong} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="button"
          // Not `disabled`: that drops the focus of whoever is waiting on it.
          aria-disabled={readyId === null}
          className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          onClick={() => {
            if (readyId !== null) {
              onInsert({
                pictureId: readyId,
                wrap,
                alt: alt.trim(),
                songId: song?.id ?? null,
                songTitle: song?.title ?? null,
              });
            }
          }}
        >
          Insert picture
        </Button>
      </DialogFooter>
    </div>
  );
};
