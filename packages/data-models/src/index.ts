/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `@fakefour/data-models`: how every model is stored, as Mongoose schemas,
 * with their indexes and delete rules (ADR-0036). It holds no connection,
 * environment variable or credential: the application, the webhook and the
 * tools each open their own and bind the models to it.
 */
export { bindModels, boundModel } from './bind';
export type { DataDocument } from './bind';
export { MODEL_DEFINITIONS, modelNameOf } from './registry';
export type { ModelKey } from './registry';
export { SERVER_ONLY_MARKER } from './kit';
export type { IndexSpec, ModelDefinition } from './kit';
export type { JsonValue, StoredRow } from './stored-row';
export { DELETE_RULES, type DeleteRule, type DeleteRuleKind } from './delete-rules';
