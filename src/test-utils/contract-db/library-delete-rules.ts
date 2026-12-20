/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Prisma } from '@prisma/client';

import type { DeleteRuleKind } from './delete-rules';

/** What the schema's word for a delete rule means, in the glossary's. */
const KIND_OF = new Map<string, DeleteRuleKind>([
  ['Cascade', 'cascade'],
  ['Restrict', 'restrict'],
  ['SetNull', 'set null'],
]);

/** A delete rule as the schema has it: the names are text, not yet known to be a model's. */
export interface SchemaDeleteRule {
  parent: string;
  child: string;
  field: string;
  /** Undefined for a rule the contract has no word for, which no written rule equals. */
  rule: DeleteRuleKind | undefined;
}

const clientName = (model: string): string => model.charAt(0).toLowerCase() + model.slice(1);

/**
 * Every delete rule the schema has. A relation that names none has the
 * default: restrict where the link is required, set null where it is optional.
 */
export const schemaDeleteRules = (): SchemaDeleteRule[] =>
  Prisma.dmmf.datamodel.models.flatMap(({ name, fields }) =>
    fields.flatMap(({ type, isRequired, relationFromFields, relationOnDelete }) =>
      (relationFromFields ?? []).map((field) => ({
        parent: clientName(type),
        child: clientName(name),
        field,
        rule: KIND_OF.get(relationOnDelete ?? (isRequired ? 'Restrict' : 'SetNull')),
      }))
    )
  );
