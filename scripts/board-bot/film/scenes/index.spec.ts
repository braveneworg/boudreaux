/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BOTS } from '../../plan/cast';
import { CLIPS } from '../../plan/clips';

import { SCENES } from './index';

/** Filmed while a script runs, and not played by a bot. */
const TIME_LAPSES = ['desktop-fill.mp4', 'desktop-clear.mp4'];

describe('SCENES', () => {
  it('has one scene for each clip that is played, and none besides', () => {
    const played = CLIPS.map(({ file }) => file).filter((file) => !TIME_LAPSES.includes(file));

    expect([...SCENES.keys()].sort()).toEqual(played.sort());
  });

  it('is played by bots, or by a visitor who signs in', () => {
    const names = BOTS.map(({ username }) => username);
    const visitors = [...SCENES].filter(([, scene]) => scene.as === null).map(([file]) => file);

    expect([...SCENES.values()].filter(({ as }) => as !== null && !names.includes(as))).toEqual([]);
    expect(visitors).toEqual(['desktop-sign-in.mp4', 'phone-sign-in.mp4']);
  });
});
