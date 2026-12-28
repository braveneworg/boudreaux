/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { doDeeds, type Shift } from './shift';

import type { Desk } from '../browser/desk';

const deedOf = (username: string, topicId: string, name: string) => ({
  username,
  topicId,
  name,
  at: new Date(0),
});

/** A desk whose pages do nothing but remember who opened them and whether they were closed. */
const desk = () => {
  const open: string[] = [];
  const visits: string[] = [];
  const pageFor = (username: string, path: string) => {
    open.push(username);
    visits.push(`${username} ${path}`);
    return {
      getByRole: () => ({}),
      getByText: () => ({ isVisible: async () => true }),
      locator: () => ({ filter: () => ({}), evaluateAll: async () => [] }),
      context: () => ({
        close: async () => {
          open.splice(open.indexOf(username), 1);
        },
      }),
    };
  };
  const opened = vi.fn(async (username: string, path: string) => {
    if (open.includes(username)) throw new Error(`${username} is in two places`);
    await Promise.resolve();
    return pageFor(username, path);
  });
  // Safe: all of a desk and of its pages that a visit without a target uses.
  return { open, visits, desk: { open: opened } as unknown as Desk };
};

const shiftWith = (at: Desk, said: string[]): Shift =>
  ({
    desk: at,
    lanes: 3,
    pace: { turn: async () => undefined },
    say: (line: string) => said.push(line),
  }) as unknown as Shift;

describe('doDeeds', () => {
  it('opens each topic once for a bot, and never two for one bot at once', async () => {
    const { open, visits, desk: at } = desk();
    const done: string[] = [];

    await doDeeds(shiftWith(at, []), {
      what: 'things',
      deeds: [deedOf('a-bot', 't1', '1'), deedOf('a-bot', 't2', '2'), deedOf('a-bot', 't1', '3')],
      titles: new Map(),
      target: () => null,
      perform: async (_topic, { name }) => {
        done.push(name);
      },
    });

    expect(visits.sort()).toEqual(['a-bot /community?topic=t1', 'a-bot /community?topic=t2']);
    expect(done.sort()).toEqual(['1', '2', '3']);
    expect(open).toEqual([]);
  });

  it('does what is asked for in the topic with the newest first, to load no more than it needs', async () => {
    const { desk: at } = desk();
    const done: string[] = [];
    const reached: string[] = [];

    await doDeeds(shiftWith(at, []), {
      what: 'things',
      deeds: [
        { ...deedOf('a-bot', 't1', 'old'), at: new Date(1) },
        { ...deedOf('a-bot', 't1', 'new'), at: new Date(2) },
      ],
      titles: new Map(),
      target: ({ name }) => {
        reached.push(name);
        return name;
      },
      perform: async (_topic, { name }) => {
        done.push(`${name} after ${reached.join(' and ')}`);
      },
    });

    expect(done).toEqual(['new after new', 'old after new and old']);
  });

  it('closes the page of a visit that failed, and tells why', async () => {
    const { open, desk: at } = desk();
    const said: string[] = [];

    await doDeeds(shiftWith(at, said), {
      what: 'things',
      deeds: [deedOf('a-bot', 't1', '1')],
      titles: new Map(),
      target: () => null,
      perform: async () => Promise.reject(new Error('Refused: too long')),
    });

    expect(open).toEqual([]);
    expect(said).toEqual(['  1 not done: Refused: too long']);
  });
});
