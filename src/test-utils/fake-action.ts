/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { MockedFunction } from 'vitest';

/** A Server Action a spec file has faked with `vi.mock`, whatever it takes and answers. */
export type FakeAction = (...given: never[]) => Promise<unknown>;

/**
 * A faked Server Action as its mock, for a spec that says what the action
 * answers without building the whole of its answer.
 */
export const fakeAction = (action: FakeAction): MockedFunction<FakeAction> => vi.mocked(action);
