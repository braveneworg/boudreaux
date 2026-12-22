/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { planRenames } from './rename-plan';

const USERS = { model: 'user', oldName: 'User', newName: 'users', fields: [] };
const PLAYLISTS = { model: 'playlist', oldName: 'Playlist', newName: 'playlists', fields: [] };

const stored = (...entries: Array<[string, number]>): Map<string, number> => new Map(entries);

describe('planRenames forward (old name → new name)', () => {
  it('renames a collection that has only its old name', () => {
    expect(planRenames([USERS], stored(['User', 9]), 'forward')).toEqual({
      steps: [{ kind: 'rename', from: 'User', to: 'users', documents: 9 }],
      refusals: [],
    });
  });

  it('passes over a collection already renamed, so a second run does nothing', () => {
    expect(planRenames([USERS], stored(['users', 9]), 'forward')).toEqual({
      steps: [{ kind: 'done', from: 'User', to: 'users', documents: 9 }],
      refusals: [],
    });
  });

  it('drops an empty collection under the new name before renaming', () => {
    expect(planRenames([USERS], stored(['User', 9], ['users', 0]), 'forward').steps).toEqual([
      { kind: 'drop empty, then rename', from: 'User', to: 'users', documents: 9 },
    ]);
  });

  it('passes over a model stored under neither name', () => {
    expect(planRenames([USERS], stored(), 'forward').steps).toEqual([
      { kind: 'absent', from: 'User', to: 'users', documents: 0 },
    ]);
  });

  // docs/lessons/mongo/a-new-name-must-not-be-created-before-the-rename.md
  it('refuses when the new name already holds documents', () => {
    expect(planRenames([USERS], stored(['User', 9], ['users', 1]), 'forward').refusals).toEqual([
      'User → users: both names hold documents (9 and 1)',
    ]);
  });

  it('refuses when the new name holds documents beside an empty old one', () => {
    expect(planRenames([USERS], stored(['User', 0], ['users', 1]), 'forward').refusals).toEqual([
      'User → users: both names exist and users holds 1 documents',
    ]);
  });

  it('lists every refusal, and the steps of the others too', () => {
    const plan = planRenames(
      [USERS, PLAYLISTS],
      stored(['User', 2], ['users', 1], ['Playlist', 3]),
      'forward'
    );

    expect([plan.refusals.length, plan.steps.map(({ kind }) => kind)]).toEqual([1, ['rename']]);
  });
});

describe('planRenames back (new name → old name)', () => {
  it('renames a collection back to its old name', () => {
    expect(planRenames([USERS], stored(['users', 9]), 'back').steps).toEqual([
      { kind: 'rename', from: 'users', to: 'User', documents: 9 },
    ]);
  });

  it('passes over a collection already renamed back', () => {
    expect(planRenames([USERS], stored(['User', 9]), 'back').steps).toEqual([
      { kind: 'done', from: 'users', to: 'User', documents: 9 },
    ]);
  });

  it('refuses when the old name holds documents too', () => {
    expect(planRenames([USERS], stored(['users', 9], ['User', 2]), 'back').refusals).toEqual([
      'users → User: both names hold documents (9 and 2)',
    ]);
  });
});
