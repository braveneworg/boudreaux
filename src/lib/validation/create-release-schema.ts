/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { z } from 'zod';

import { FORMATS } from '@/lib/types/media-models';
import type { CreditDecisions } from '@/lib/utils/credit-confirmation';

import { coverArtUrl, editedCoverArtUrl } from './cover-art-schema';
import { objectId } from './primitives';

const formatValues = Object.values(FORMATS);

// MongoDB ObjectId regex pattern

export const releaseBaseSchema = z.object({
  title: z
    .string()
    .min(1, { message: 'Title is required' })
    .max(200, { message: 'Title must be less than 200 characters' }),
  releasedOn: z.string().min(1, { message: 'Release date is required' }),
  coverArt: coverArtUrl,
  formats: z
    .array(z.enum(formatValues as [string, ...string[]]))
    .min(1, { message: 'At least one format is required' }),
  artistIds: z.array(objectId).optional(),
  labels: z
    .string()
    .max(500, { message: 'Labels must be less than 500 characters' })
    .optional()
    .or(z.literal('')),
  catalogNumber: z
    .string()
    .max(100, { message: 'Catalog number must be less than 100 characters' })
    .optional()
    .or(z.literal('')),
  description: z
    .string()
    .max(5000, { message: 'Description must be less than 5000 characters' })
    .optional()
    .or(z.literal('')),
  notes: z
    .string()
    // Generated release notes run to three or four paragraphs of ~600 chars.
    .max(4000, { message: 'Notes must be less than 4000 characters' })
    .optional()
    .or(z.literal('')),
  executiveProducedBy: z
    .string()
    .max(500, { message: 'Executive produced by must be less than 500 characters' })
    .optional()
    .or(z.literal('')),
  coProducedBy: z
    .string()
    .max(500, { message: 'Co-produced by must be less than 500 characters' })
    .optional()
    .or(z.literal('')),
  masteredBy: z
    .string()
    .max(500, { message: 'Mastered by must be less than 500 characters' })
    .optional()
    .or(z.literal('')),
  mixedBy: z
    .string()
    .max(500, { message: 'Mixed by must be less than 500 characters' })
    .optional()
    .or(z.literal('')),
  recordedBy: z
    .string()
    .max(500, { message: 'Recorded by must be less than 500 characters' })
    .optional()
    .or(z.literal('')),
  artBy: z
    .string()
    .max(500, { message: 'Art by must be less than 500 characters' })
    .optional()
    .or(z.literal('')),
  designBy: z
    .string()
    .max(500, { message: 'Design by must be less than 500 characters' })
    .optional()
    .or(z.literal('')),
  photographyBy: z
    .string()
    .max(500, { message: 'Photography by must be less than 500 characters' })
    .optional()
    .or(z.literal('')),
  linerNotesBy: z
    .string()
    .max(500, { message: 'Liner notes by must be less than 500 characters' })
    .optional()
    .or(z.literal('')),
  publishedAt: z.string().optional().or(z.literal('')),
  featuredOn: z.string().optional().or(z.literal('')),
  featuredUntil: z.string().optional().or(z.literal('')),
  featuredDescription: z
    .string()
    .max(500, { message: 'Featured description must be less than 500 characters' })
    .optional()
    .or(z.literal('')),
  suggestedPrice: z
    .string()
    .optional()
    .or(z.literal(''))
    .refine(
      (val) => {
        if (!val || val === '') return true;
        const num = parseFloat(val);
        return Number.isFinite(num) && num > 0;
      },
      { message: 'Suggested price must be a positive number' }
    )
    .refine(
      (val) => {
        if (!val || val === '') return true;
        return /^\d+(?:\.\d\d|\.\d)?$/.test(val);
      },
      { message: 'Suggested price must have at most 2 decimal places' }
    ),
  createdBy: objectId.optional(),
});

export const createReleaseSchema = releaseBaseSchema.refine(
  (data) => {
    const hasArtists = data.artistIds && data.artistIds.length > 0;
    return hasArtists;
  },
  {
    message: 'At least one Artist is required',
    path: ['artistIds'],
  }
);

/**
 * {@link createReleaseSchema} for a release that exists: it lets an inline
 * cover through, because the release may store one from before #988. The
 * update action refuses any that is not the stored one.
 */
export const editReleaseSchema = createReleaseSchema.safeExtend({ coverArt: editedCoverArtUrl });

export type ReleaseFormData = z.infer<typeof createReleaseSchema>;

/**
 * Input of the release update action: the form's values plus the admin's
 * credit decisions (ADR-0015), which come from the confirmation dialog, not
 * the form.
 */
export type ReleaseActionInput = ReleaseFormData & { creditDecisions?: CreditDecisions };

/**
 * Input of the release create action: an update's input plus the ObjectId the
 * form pre-generated so uploads can be keyed to the release before it exists.
 */
export type CreateReleaseActionInput = ReleaseActionInput & { preGeneratedId?: string };
