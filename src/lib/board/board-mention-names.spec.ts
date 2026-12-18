/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardMentionNames } from './board-mention-names';

const author = (username: string | null) => ({ id: username ?? 'x', username, avatarHash: '' });

describe('boardMentionNames', () => {
  it('offers the topic’s creator, the people shown on it and whoever wrote a loaded message', () => {
    expect(
      boardMentionNames({ creator: author('ann'), participants: [author('bo')] }, [
        { author: author('cy') },
      ])
    ).toEqual(['ann', 'bo', 'cy']);
  });

  it('offers each name once, in alphabetical order whatever its case', () => {
    expect(
      boardMentionNames({ creator: author('Zed'), participants: [author('ann'), author('Zed')] }, [
        { author: author('bo') },
        { author: author('ann') },
      ])
    ).toEqual(['ann', 'bo', 'Zed']);
  });

  it('leaves out a removed member and a member with no username', () => {
    expect(
      boardMentionNames({ creator: null, participants: [author(null)] }, [{ author: null }])
    ).toEqual([]);
  });

  it('offers no one while no topic is open', () => {
    expect(boardMentionNames(null, [])).toEqual([]);
  });
});
