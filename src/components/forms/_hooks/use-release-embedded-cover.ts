/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useQueryClient } from '@tanstack/react-query';

import { markReleaseQueriesStale } from '@/hooks/mutations/use-release-mutations';
import type { ReleaseFormData } from '@/lib/validation/create-release-schema';

import { coverCreatedRelease, fillEmptyCover } from '../release-embedded-cover';

import type { ReleaseAutoCreatedPayload } from '../digital-formats/types';
import type { UseFormReturn } from 'react-hook-form';

interface UseReleaseEmbeddedCoverOptions {
  form: UseFormReturn<ReleaseFormData>;
  /** Opens the edit page of a release an MP3 upload created. */
  openRelease: (releaseId: string) => void;
}

export interface UseReleaseEmbeddedCoverReturn {
  /**
   * True while a cover is being stored, and from then on once the form is
   * opening a created release. The form takes no submit and no other cover
   * meanwhile.
   */
  isStoringCover: boolean;
  /** Report a cover upload the admin started; it wins over an MP3's picture. */
  trackCoverUpload: (upload: Promise<void>) => void;
  /** Create mode: store the cover of the created release, then open it. */
  coverThenOpen: (created: ReleaseAutoCreatedPayload) => Promise<void>;
  /** Edit mode: fill the release's empty cover with an MP3's picture. */
  fillCover: (releaseId: string, cover: File | undefined) => Promise<void>;
}

/** What the release form does with the picture an MP3 carries, and when. */
export const useReleaseEmbeddedCover = ({
  form,
  openRelease,
}: UseReleaseEmbeddedCoverOptions): UseReleaseEmbeddedCoverReturn => {
  const [isStoringCover, setIsStoringCover] = useState(false);
  const queryClient = useQueryClient();
  const isFilling = useRef(false);
  const isMounted = useRef(false);
  const coverUpload = useRef<Promise<void> | undefined>(undefined);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const trackCoverUpload = useCallback((upload: Promise<void>): void => {
    coverUpload.current = upload;
    void upload.finally(() => {
      if (coverUpload.current === upload) coverUpload.current = undefined;
    });
  }, []);

  const coverThenOpen = useCallback(
    async (created: ReleaseAutoCreatedPayload): Promise<void> => {
      setIsStoringCover(true);
      try {
        await coverCreatedRelease(created, form, coverUpload.current);
      } finally {
        void markReleaseQueriesStale(queryClient);
        // An admin who left the page meanwhile is not brought back.
        if (isMounted.current) openRelease(created.releaseId);
      }
    },
    [form, openRelease, queryClient]
  );

  const fillCover = useCallback(
    async (releaseId: string, cover: File | undefined): Promise<void> => {
      // Two pictures would race for the release's one cover key.
      if (isFilling.current) return;
      isFilling.current = true;
      setIsStoringCover(true);
      try {
        await fillEmptyCover(releaseId, cover, form, coverUpload.current);
      } finally {
        void markReleaseQueriesStale(queryClient);
        isFilling.current = false;
        setIsStoringCover(false);
      }
    },
    [form, queryClient]
  );

  return { isStoringCover, trackCoverUpload, coverThenOpen, fillCover };
};
