/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useRef, useState } from 'react';

import { useRouter } from 'next/navigation';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';

import { EntityDeleteButton } from '@/components/forms/entity-delete-button';
import type { ReleaseOption } from '@/components/forms/fields/release-select';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { Separator } from '@/components/ui/separator';
import { ZinePanel } from '@/components/ui/zine-panel';
import {
  useCreateFeaturedArtistMutation,
  useDeleteFeaturedArtistMutation,
  useUpdateFeaturedArtistCoverArtMutation,
  useUpdateFeaturedArtistMutation,
} from '@/hooks/mutations/use-featured-artist-mutations';
import { useSession } from '@/hooks/use-session';
import type { FormState } from '@/lib/types/form-state';
import { error } from '@/lib/utils/console-logger';
import { generateObjectId } from '@/lib/utils/generate-object-id';
import {
  createFeaturedArtistSchema,
  editFeaturedArtistSchema,
  type FeaturedArtistFormData,
} from '@/lib/validation/create-featured-artist-schema';

import { useEntitySubmit } from './_hooks/use-entity-submit';
import { DisplaySettingsSection } from './sections/display-settings-section';
import { FeaturedArtistFormHeader } from './sections/featured-artist-form-header';
import { MediaAssociationsSection } from './sections/media-associations-section';
import { useDigitalFormatSync } from './sections/use-digital-format-sync';
import { useFeaturedArtistFormLoad } from './sections/use-featured-artist-form-load';

type FormFieldName = keyof FeaturedArtistFormData;

interface FeaturedArtistFormProps {
  featuredArtistId?: string;
}

const ToastContent = ({
  displayName,
  isEditMode,
}: {
  displayName: string;
  isEditMode: boolean;
}) => (
  <>
    Featured artist <b>{displayName || 'entry'}</b> {isEditMode ? 'updated' : 'created'}{' '}
    successfully.
  </>
);

export const FeaturedArtistForm = ({
  featuredArtistId: initialFeaturedArtistId,
}: FeaturedArtistFormProps) => {
  const [isPending, setIsPending] = useState(false);
  const [featuredArtistId, setFeaturedArtistId] = useState<string | null>(
    initialFeaturedArtistId || null
  );
  const [preGeneratedId] = useState(() => initialFeaturedArtistId ?? generateObjectId());
  const isEditMode = featuredArtistId !== null;
  const router = useRouter();
  const { createFeaturedArtistAsync } = useCreateFeaturedArtistMutation();
  const { updateFeaturedArtistAsync } = useUpdateFeaturedArtistMutation();
  const { updateFeaturedArtistCoverArtAsync } = useUpdateFeaturedArtistCoverArtMutation();
  const { deleteFeaturedArtistAsync } = useDeleteFeaturedArtistMutation();
  const { data: _session } = useSession();
  const formRef = useRef<HTMLFormElement>(null);

  const form = useForm<FeaturedArtistFormData>({
    resolver: zodResolver(
      initialFeaturedArtistId ? editFeaturedArtistSchema : createFeaturedArtistSchema
    ),
    defaultValues: {
      displayName: '',
      description: '',
      coverArt: '',
      position: 0,
      featuredOn: new Date().toISOString().split('T')[0],
      featuredUntil: '',
      digitalFormatId: '',
      releaseId: '',
    },
  });
  const { control, setValue } = form;
  const watchedReleaseId = useWatch({ control, name: 'releaseId' }) as string | undefined;
  const [derivedArtistIds, setDerivedArtistIds] = useState<string[]>([]);
  const [derivedArtistNames, setDerivedArtistNames] = useState<string[]>([]);
  const [formatStatus, setFormatStatus] = useState<'idle' | 'loading' | 'found' | 'missing'>(
    'idle'
  );
  const [formatFileCount, setFormatFileCount] = useState(0);
  const [formatTracks, setFormatTracks] = useState<
    { trackNumber: number; title: string | null; fileName: string }[]
  >([]);

  const isLoadingFeaturedArtist = useFeaturedArtistFormLoad(initialFeaturedArtistId, form, {
    setDerivedArtistIds,
    setDerivedArtistNames,
    setFormatStatus,
  });

  useDigitalFormatSync(watchedReleaseId, isLoadingFeaturedArtist, form, {
    setFormatStatus,
    setFormatFileCount,
    setFormatTracks,
  });

  const handleDateSelect = (dateString: string, fieldName: string) => {
    const dateOnly = dateString ? dateString.split('T')[0] : '';
    setValue(fieldName as FormFieldName, dateOnly);
  };

  const handleReleaseChange = (release: ReleaseOption | null) => {
    if (release?.artistReleases && release.artistReleases.length > 0) {
      const ids = release.artistReleases.map((ar) => ar.artist.id);
      const names = release.artistReleases
        .map((ar) => {
          if (ar.artist.displayName) return ar.artist.displayName;
          const first = ar.artist.firstName ?? '';
          const last = ar.artist.surname ?? '';
          const full = `${first} ${last}`.trim();
          return full || null;
        })
        .filter((n): n is string => !!n);
      setDerivedArtistIds(ids);
      setDerivedArtistNames(names);
    } else if (!release) {
      setDerivedArtistIds([]);
      setDerivedArtistNames([]);
    }
  };

  const submit = useEntitySubmit<FeaturedArtistFormData, FormState>({
    entity: 'featured artist',
    form,
    create: (values) => createFeaturedArtistAsync({ ...values, artistIds: derivedArtistIds }),
    update: (id, values) =>
      updateFeaturedArtistAsync({
        featuredArtistId: id,
        values: { ...values, artistIds: derivedArtistIds },
      }),
    onSuccess: (result, values, mode) => {
      const createdId = result.data?.featuredArtistId;
      if (mode === 'create' && typeof createdId === 'string') {
        setFeaturedArtistId(createdId);
      }
      toast.success(
        <ToastContent displayName={values.displayName || ''} isEditMode={mode === 'update'} />
      );
      router.push('/admin?entity=featuredArtist');
    },
  });

  const handleSubmit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const isValid = await form.trigger();
    if (!isValid) {
      const errorFields = Object.keys(form.formState.errors);
      toast.error(`Validation failed on: ${errorFields.join(', ')}`);
      return;
    }
    setIsPending(true);
    try {
      await submit(formRef.current, featuredArtistId, form.getValues());
    } catch (err) {
      error('Featured artist submission failed:', err);
      toast.error('An unexpected error occurred while saving.');
    } finally {
      setIsPending(false);
    }
  };

  const handleCancel = () => {
    router.push('/admin/featured-artists');
  };

  const handleUploadComplete = featuredArtistId
    ? async (cdnUrl: string) => {
        const result = await updateFeaturedArtistCoverArtAsync({
          featuredArtistId,
          coverArt: cdnUrl,
        });
        if (!result.success) {
          throw new Error(result.error ?? 'Failed to save cover art');
        }
      }
    : undefined;

  if (isLoadingFeaturedArtist) {
    return (
      <div className="flex items-center justify-center p-8">
        <div className="text-zinc-950">Loading featured artist...</div>
      </div>
    );
  }

  return (
    <ZinePanel
      accent="storm"
      tape={false}
      contentClassName="space-y-6"
      breadcrumbs={[
        { anchorText: 'Admin', url: '/admin', isActive: false },
        { anchorText: 'Featured Artists', url: '/admin/featured-artists', isActive: false },
        { anchorText: isEditMode ? 'Edit' : 'New', url: '#', isActive: true },
      ]}
    >
      <FeaturedArtistFormHeader isEditMode={isEditMode} />

      <Form {...form}>
        <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-6">
          <div className="space-y-6">
            <MediaAssociationsSection
              control={control}
              formatStatus={formatStatus}
              formatFileCount={formatFileCount}
              formatTracks={formatTracks}
              derivedArtistNames={derivedArtistNames}
              onReleaseChange={handleReleaseChange}
            />

            <Separator />

            <DisplaySettingsSection
              control={control}
              setValue={setValue}
              form={form}
              isPending={isPending}
              derivedArtistIds={derivedArtistIds}
              preGeneratedId={preGeneratedId}
              featuredArtistId={featuredArtistId}
              onDateSelect={handleDateSelect}
              onUploadComplete={handleUploadComplete}
            />
          </div>

          <div className="flex justify-between pt-6">
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={handleCancel} disabled={isPending}>
                Cancel
              </Button>
              {isEditMode && featuredArtistId && (
                <EntityDeleteButton
                  label="Delete Featured Artist"
                  title="Delete this featured artist?"
                  description="This permanently removes the featured artist entry and cannot be undone."
                  successMessage="Featured artist deleted successfully"
                  failureMessage="Failed to delete featured artist"
                  redirectTo="/admin/featured-artists"
                  disabled={isPending}
                  onDelete={() => deleteFeaturedArtistAsync({ featuredArtistId })}
                />
              )}
            </div>
            <Button type="submit" disabled={isPending}>
              {isPending ? 'Saving...' : isEditMode ? 'Save Changes' : 'Create Featured Artist'}
            </Button>
          </div>
        </form>
      </Form>
    </ZinePanel>
  );
};
