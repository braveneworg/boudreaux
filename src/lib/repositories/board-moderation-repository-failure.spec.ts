/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fakeModel, fakeQuery, NO_SERVER, useFakeModels } from '@/test-utils/fake-data-model';

import { BoardModerationRepository } from './board-moderation-repository';

// How a failure leaves the repository (ADR-0037). What its methods read and
// write is in `board-moderation-repository.spec.ts`.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const messages = fakeModel();

describe('BoardModerationRepository, a failure', () => {
  beforeEach(() => {
    useFakeModels({ boardMessage: messages });
  });

  it('countHeld fails as an UNAVAILABLE DataError when no database server can be reached', async () => {
    messages.countDocuments.mockReturnValueOnce(fakeQuery(null, NO_SERVER));

    await expect(BoardModerationRepository.countHeld()).rejects.toMatchObject({
      name: 'DataError',
      code: 'UNAVAILABLE',
    });
  });
});
