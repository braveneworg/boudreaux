/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BOARD_PICK_KINDS } from '../enums';
import { oneOf, optional, required } from '../fields';
import { ObjectId, defineModel, unique } from '../kit';

/**
 * A topic tag or topic category a moderator archived. The row is the whole
 * of it: no topic is changed, each read of the topics leaves out what is
 * listed here, and deleting the row restores it. One deleted for good keeps
 * its row, so that no new topic uses it.
 */
export const boardArchivedPick = defineModel(
  'BoardArchivedPick',
  'boardArchivedPicks',
  {
    kind: oneOf(BOARD_PICK_KINDS),
    value: required(String),
    archivedAt: required(Date),
    archivedBy: required(ObjectId),
    /** Set once an admin deleted it for good: no topic has it any more, and it cannot be restored. */
    deletedAt: optional(Date),
  },
  { indexes: [unique({ kind: 1, value: 1 })] }
);
