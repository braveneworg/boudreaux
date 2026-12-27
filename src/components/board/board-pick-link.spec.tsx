/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { BoardPickBar, BoardPickLink } from './board-pick-link';

const searchParams = vi.hoisted(() => ({ current: new URLSearchParams() }));

vi.mock('next/navigation', () => ({ useSearchParams: () => searchParams.current }));

const TOPIC_ID = 'c'.repeat(24);
const TAG = { kind: 'tag', value: 'flexi' } as const;
const CATEGORY = { kind: 'category', value: 'RECORDS' } as const;
const pushState = vi.spyOn(globalThis.history, 'pushState');

const at = (query: string): void => {
  searchParams.current = new URLSearchParams(query);
};

beforeEach(() => {
  at('');
  pushState.mockReset();
});

describe('BoardPickLink', () => {
  it('leads to the topics with its tag', () => {
    render(<BoardPickLink pick={TAG} />);

    const link = screen.getByRole('link', { name: '#flexi, show its topics' });
    expect(link).toHaveAttribute('href', '/community?tag=flexi');
    expect(link).toHaveTextContent('#flexi');
  });

  it('leads to the topics in its category, in place of the tag picked before', () => {
    at('tag=zines');

    render(<BoardPickLink pick={CATEGORY} />);

    expect(screen.getByRole('link', { name: 'Records, show its topics' })).toHaveAttribute(
      'href',
      '/community?category=records'
    );
  });

  it('keeps the open topic, and puts the list first where one column fits', async () => {
    at(`topic=${TOPIC_ID}`);
    render(<BoardPickLink pick={TAG} />);

    await userEvent.click(screen.getByRole('link'));

    expect(pushState.mock.calls).toEqual([
      [null, '', `/community?topic=${TOPIC_ID}&tag=flexi&list=first`],
    ]);
  });

  it.each([
    ['tag=flexi', 'true'],
    ['tag=zines', null],
  ])('is marked as the one picked only when it is: %s', (query, current) => {
    at(query);

    render(<BoardPickLink pick={TAG} />);

    expect(screen.getByRole('link').getAttribute('aria-current')).toBe(current);
  });
});

describe('BoardPickBar', () => {
  it('says what the list is narrowed to, and leads back to every topic', () => {
    at(`topic=${TOPIC_ID}&tag=flexi&list=first`);

    render(<BoardPickBar pick={TAG} />);

    expect(screen.getByText('Showing only')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: '#flexi, show every topic again' });
    expect(link).toHaveAttribute('href', `/community?topic=${TOPIC_ID}&list=first`);
  });
});
