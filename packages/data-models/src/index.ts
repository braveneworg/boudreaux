/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `@fakefour/data-models`: how every model is stored, as Mongoose schemas,
 * with their indexes and delete rules (ADR-0036). It applies those rules
 * ({@link applyDeleteRules}) and reads a stored document as its row
 * ({@link toRow}). It holds no connection, environment variable or
 * credential: the application, the webhook and the tools each open their
 * own, bind the models to it, and hand it in.
 */
export { bindModels, boundModel } from './bind';
export type { DataDocument } from './bind';
export { MODEL_DEFINITIONS, modelNameOf } from './registry';
export type { ModelKey } from './registry';
export { SERVER_ONLY_MARKER } from './kit';
export type { IndexSpec, ModelDefinition } from './kit';
export type { JsonValue, StoredRow } from './stored-row';
export { DELETE_RULES, type DeleteRule, type DeleteRuleKind } from './delete-rules';
export { applyDeleteRules, DeleteRefusedError } from './apply-delete-rules';
export type { RecordFilter, RemovalOptions } from './apply-delete-rules';
export { projectionOf, toPartialRow, toRow } from './read-row';
export type { Row } from './read-row';
