/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { z } from 'zod';

import { editedOptionalCoverArtUrl, optionalCoverArtUrl } from './cover-art-schema';
import { objectId } from './primitives';

export const createFeaturedArtistSchema = z.object({
  displayName: z
    .string()
    .max(200, { message: 'Display name must be less than 200 characters' })
    .optional()
    .or(z.literal('')),
  description: z
    .string()
    .max(2000, { message: 'Description must be less than 2000 characters' })
    .optional()
    .or(z.literal('')),
  coverArt: optionalCoverArtUrl,
  position: z
    .number()
    .int({ message: 'Position must be a whole number' })
    .min(0, { message: 'Position must be 0 or greater' }),
  featuredOn: z.string().optional().or(z.literal('')),
  featuredUntil: z.string().optional().or(z.literal('')),
  digitalFormatId: objectId,
  releaseId: objectId,
  featuredTrackNumber: z
    .number()
    .int({ message: 'Featured track number must be a whole number' })
    .min(1, { message: 'Featured track number must be at least 1' })
    .optional(),
  publishedOn: z.string().optional().or(z.literal('')),
});

/**
 * {@link createFeaturedArtistSchema} for an entry that exists: it lets an
 * inline cover through, because the entry may store one from before #988. The
 * update action refuses any that is not the stored one.
 */
export const editFeaturedArtistSchema = createFeaturedArtistSchema.extend({
  coverArt: editedOptionalCoverArtUrl,
});

export type FeaturedArtistFormData = z.infer<typeof createFeaturedArtistSchema>;

/**
 * Input of the featured-artist create and update actions: the form's values
 * plus the artists credited on the chosen release, which the form derives
 * rather than edits. The same field rules as the form, so a value that passes
 * the form passes the action without coercion.
 */
export const featuredArtistActionSchema = createFeaturedArtistSchema.extend({
  artistIds: z.array(objectId),
});

/** {@link featuredArtistActionSchema} for the update action. */
export const editFeaturedArtistActionSchema = featuredArtistActionSchema.extend({
  coverArt: editedOptionalCoverArtUrl,
});

export type FeaturedArtistActionInput = z.infer<typeof featuredArtistActionSchema>;
