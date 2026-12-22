/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The visibility rules: whether the public may see a record. Each rule is
 * declared once, as the fields it reads and the state each one must be in,
 * and is read two ways: as a Mongo `filter` a query spreads in, and as a
 * predicate over a row already loaded (`rows.filter(publicArtist.matches)`).
 * `visibility.contract.spec.ts` proves on Docker Mongo that the two agree on
 * every way a field can be stored.
 *
 * Nothing here is restricted to the server: the predicates reach client
 * bundles through `artist-release-credits`.
 */

import { isPresent, isUnset } from './filter-kit';

/** A field a rule reads either holds a value (`set`) or is null or absent (`unset`). */
type FieldState = 'set' | 'unset';

/** A rule's declaration: each field it reads, and the state that field must be in. */
type Declaration = Record<string, FieldState>;

/** The fields a declaration requires to be in `state`. */
type FieldsIn<D extends Declaration, S extends FieldState> = {
  [F in keyof D]: D[F] extends S ? F : never;
}[keyof D] &
  string;

/**
 * The Mongo filter a declaration emits: every set field `$ne: null`, every
 * unset field `null`. MongoDB reads an absent field as null, so the filter
 * needs no `OR` and spreads beside a caller's own clauses.
 */
type RuleFilter<D extends Declaration> = ReturnType<typeof isPresent<FieldsIn<D, 'set'>>> &
  ReturnType<typeof isUnset<FieldsIn<D, 'unset'>>>;

/** The row a rule's predicate reads: each declared field, stored or not. */
type RuleFields<D extends Declaration> = { -readonly [F in keyof D]?: Date | string | null };

/** One visibility rule, read two ways. */
interface VisibilityRule<D extends Declaration> {
  /** The Mongo filter, for a Mongoose query. */
  filter: RuleFilter<D>;
  /** The predicate over a loaded row. Works unbound, as a filter callback. */
  matches: (row: RuleFields<D>) => boolean;
}

/** Set means `!= null`; unset means `== null`, so an absent field and a null one alike. */
const isInState = (value: unknown, state: FieldState): boolean =>
  state === 'set' ? value != null : value == null;

/**
 * Emit a rule's two forms from its declaration: the filter takes each
 * field's clause from the filter kit, and the predicate checks each field's
 * state on the row.
 */
const visibilityRule = <const D extends Declaration>(declaration: D): VisibilityRule<D> => {
  const fields = Object.entries(declaration);

  return {
    // Safe: one clause per declared field, each the kit's clause for its state.
    filter: Object.assign(
      {},
      ...fields.map(([field, state]) => (state === 'set' ? isPresent(field) : isUnset(field)))
    ) as RuleFilter<D>,
    matches: (row) => {
      const stored = new Map(Object.entries(row));
      return fields.every(([field, state]) => isInState(stored.get(field), state));
    },
  };
};

/**
 * A public artist (ADR-0015, ADR-0016): published and not soft-deleted.
 * Whether the artist is still on the label plays no part. Every public read
 * applies it: to the artist a page is about, and to the artists a release
 * credits, a band lists, a featured row names, or a tour date headlines. A read that must
 * see the hidden artists first (the artist page derives each release credit
 * from the full credit order) drops them afterwards with `publicArtist.matches`.
 */
export const publicArtist = visibilityRule({
  publishedOn: 'set',
  deletedOn: 'unset',
});

/**
 * A listed Release: published and not soft-deleted. The only rule a public
 * Release read may use, and the release half of a listed artist (ADR-0007,
 * ADR-0022).
 */
export const listedRelease = visibilityRule({
  publishedAt: 'set',
  deletedOn: 'unset',
});

/** The artist fields the public artist rule reads. */
export type PublicArtistFields = Parameters<typeof publicArtist.matches>[0];

/** The release fields the listed Release rule reads. */
export type ListedReleaseFields = Parameters<typeof listedRelease.matches>[0];
