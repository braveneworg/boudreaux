/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { useWatch } from 'react-hook-form';

import type {
  DigitalFormatsAccordionProps,
  ExtractedAudioMetadata,
} from '@/components/forms/digital-formats/types';

import { cover, RELEASE_ID } from './cover-upload-boundary';

import type { Control, FieldValues } from 'react-hook-form';

/**
 * Stand-ins for the two fields of the release form that bring it a cover.
 * The accordion reports an MP3 the way the real one does; the cover field
 * shows the value the form holds. Mock the real modules with
 * `releaseFormStandIns`, and set `mp3` and `chosen` before each case renders.
 */

/** What the accordion reports of the MP3. */
export const mp3: { metadata: ExtractedAudioMetadata } = { metadata: {} };

/** The cover the admin chooses, and the upload that brings it. */
export const chosen: { coverArt: string; upload: Promise<void> } = {
  coverArt: '',
  upload: Promise.resolve(),
};

export const resetCoverScene = (): void => {
  mp3.metadata = { album: 'My Album', embeddedCover: cover() };
  chosen.coverArt = '';
  chosen.upload = Promise.resolve();
};

const DigitalFormatsAccordion = ({
  onMetadataExtracted,
  onReleaseAutoCreated,
}: DigitalFormatsAccordionProps) => (
  <div>
    <button type="button" onClick={() => onMetadataExtracted?.(mp3.metadata)}>
      Read the MP3
    </button>
    <button
      type="button"
      onClick={() =>
        onReleaseAutoCreated?.({
          releaseId: RELEASE_ID,
          releaseTitle: 'My Album',
          metadata: mp3.metadata,
        })
      }
    >
      Create the release
    </button>
  </div>
);

interface CoverArtFieldProps {
  control: Control<FieldValues>;
  name: string;
  setValue: (name: string, value: string) => void;
  disabled: boolean;
  onUploadStart: (upload: Promise<void>) => void;
}

const CoverArtField = ({
  control,
  name,
  setValue,
  disabled,
  onUploadStart,
}: CoverArtFieldProps) => {
  const chooseCover = () =>
    onUploadStart(chosen.upload.then(() => setValue(name, chosen.coverArt)));
  return (
    <>
      <output data-testid="cover-value">{useWatch({ control, name })}</output>
      <button type="button" disabled={disabled} onClick={chooseCover}>
        Choose a cover
      </button>
    </>
  );
};

export const releaseFormStandIns = {
  digitalFormats: { DigitalFormatsAccordion },
  coverArtField: { CoverArtField },
};
