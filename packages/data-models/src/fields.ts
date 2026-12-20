/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Schema, type SchemaDefinition } from 'mongoose';

/**
 * The few shapes a field is declared in. `StoredRow` reads a model's row
 * type off these shapes, so a field declared any other way has no type.
 */

/** A field every write must give: Prisma's non-optional scalar. */
export const required = <T>(type: T): { readonly type: T; readonly required: true } => ({
  type,
  required: true,
});

/** A field that may be absent or `null`: Prisma's `?`. */
export const optional = <T>(type: T): { readonly type: T } => ({ type });

/** A field stored with `value` when a write leaves it out, and never `null`. */
export const withDefault = <T, V>(
  type: T,
  value: V
): { readonly type: T; readonly required: true; readonly default: V } => ({
  type,
  required: true,
  default: value,
});

/** A field that may be `null`, stored with `value` when a write leaves it out. */
export const optionalWithDefault = <T, V>(
  type: T,
  value: V
): { readonly type: T; readonly required: false; readonly default: V } => ({
  type,
  required: false,
  default: value,
});

/** A moment stamped with the time of the write when the write leaves it out. */
export const stampedNow = {
  type: Date,
  required: true,
  default: Date.now,
} as const;

/** A list, left absent when a write leaves it out, as Prisma leaves it. */
export const list = <T>(type: T): { readonly type: readonly [T]; readonly default: undefined } => ({
  type: [type],
  default: undefined,
});

/** One of these words. */
export const oneOf = <const V extends readonly string[]>(
  values: V
): { readonly type: StringConstructor; readonly enum: V; readonly required: true } => ({
  type: String,
  enum: values,
  required: true,
});

/** One of these words, stored as `value` when a write leaves it out. */
export const oneOfWithDefault = <const V extends readonly string[]>(
  values: V,
  value: V[number]
): {
  readonly type: StringConstructor;
  readonly enum: V;
  readonly required: true;
  readonly default: V[number];
} => ({ type: String, enum: values, required: true, default: value });

/** A list of these words, left absent when a write leaves it out. */
export const listOf = <const V extends readonly string[]>(
  values: V
): {
  readonly type: readonly [{ readonly type: StringConstructor; readonly enum: V }];
  readonly default: undefined;
} => ({ type: [{ type: String, enum: values }], default: undefined });

/** Marks an embedded schema with the definition it was made from, for `StoredRow`. */
declare const definitionOf: unique symbol;

/** A schema for a document stored inside another, typed by its definition. */
export type EmbeddedSchema<D extends SchemaDefinition> = Schema & {
  readonly [definitionOf]?: D;
};

/** A document stored inside another: no id of its own, and no unknown field. */
export const embedded = <const D extends SchemaDefinition>(definition: D): EmbeddedSchema<D> =>
  new Schema(definition, { _id: false, strict: 'throw' });
