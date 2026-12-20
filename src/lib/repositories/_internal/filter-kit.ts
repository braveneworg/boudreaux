/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Null-safe and text filters for Mongoose, the counterpart of `where-kit.ts`
 * (ADR-0036).
 *
 * An optional field can be stored set, `null`, or absent from the document.
 * Unlike Prisma's, a MongoDB filter treats absent as null: `{ field: null }`
 * matches both, and `{ field: { $ne: null } }` excludes both. These helpers
 * are still the one spelling of the rule, so a repository never reasons
 * about absent fields by hand. Proved by `filter-kit.contract.spec.ts`.
 */

// Safe, in each cast below: the object holds exactly one key, `field`, so
// it is the record keyed by `F` that it is cast to.

/** "Never set": the field is `null` or absent from the document. */
export const isUnset = <F extends string>(field: F): Record<F, null> =>
  ({ [field]: null }) as Record<F, null>;

/**
 * A field read with a default: documents where `field` holds `value`, plus
 * those where it is null or absent, which documents written before the
 * field existed are read as.
 */
export const isUnsetOr = <F extends string, V>(field: F, value: V): Record<F, { $in: [V, null] }> =>
  ({ [field]: { $in: [value, null] } }) as Record<F, { $in: [V, null] }>;

/** "Set": the field holds a value that is not null. */
export const isPresent = <F extends string>(field: F): Record<F, { $ne: null }> =>
  ({ [field]: { $ne: null } }) as Record<F, { $ne: null }>;

/** Documents every clause matches. */
export const allOf = <C extends object[]>(...clauses: C): { $and: C } => ({ $and: clauses });

/** Every character a regular expression reads as syntax. */
const REGEX_SYNTAX = /[.*+?^${}()|[\]\\]/g;

/** A value with its regular-expression syntax escaped, so it is read as text. */
const asText = (value: string): string => value.replace(REGEX_SYNTAX, '\\$&');

/** A case-insensitive pattern MongoDB runs, written for its regular-expression engine. */
interface TextPattern {
  $regex: string;
  $options: 'i';
}

const insensitive = (pattern: string): TextPattern => ({ $regex: pattern, $options: 'i' });

/**
 * The whole value and nothing more: `^` and `\z`, not `$`, which also
 * matches before a final newline.
 */
const whole = (pattern: string): string => `^${pattern}\\z`;

/**
 * The text filters. MongoDB compares text case-insensitively only through a
 * regular expression, so every one is built here, where the value is escaped
 * first: written by hand, `.*` would match every document, `a.c` would match
 * "abc", and `(` would fail the query. `text-filter-seam.spec.ts` fails if one
 * is written anywhere else.
 */

/** "Contains this text", for a term someone typed. */
export const containsText = (term: string): TextPattern => insensitive(asText(term));

/** "Is this text, whatever the case": a name looked up or checked for a duplicate. */
export const equalsText = (value: string): TextPattern => insensitive(whole(asText(value)));

/** "Is one of these texts, whatever the case". No values match nothing. */
export const inTexts = (values: string[]): TextPattern | { $in: [] } =>
  values.length === 0 ? { $in: [] } : insensitive(whole(`(?:${values.map(asText).join('|')})`));
