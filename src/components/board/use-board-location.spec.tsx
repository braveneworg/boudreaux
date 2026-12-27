/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { BoardLink, useBoardLocation } from './use-board-location';

const searchParams = vi.hoisted(() => ({ current: new URLSearchParams() }));

vi.mock('next/navigation', () => ({ useSearchParams: () => searchParams.current }));

const TOPIC_ID = 'c'.repeat(24);
const pushState = vi.spyOn(globalThis.history, 'pushState');

beforeEach(() => {
  searchParams.current = new URLSearchParams();
  pushState.mockReset();
});

describe('useBoardLocation', () => {
  it('reads where the reader is from the address', () => {
    searchParams.current = new URLSearchParams(`topic=${TOPIC_ID}&view=search&q=flexi`);

    const { result } = renderHook(() => useBoardLocation());

    expect(result.current).toMatchObject({ topicId: TOPIC_ID, view: 'search', q: 'flexi' });
  });

  it('goes to a place by adding it to the history, without a navigation', () => {
    const { result } = renderHook(() => useBoardLocation());

    result.current.go({ topicId: TOPIC_ID });

    expect(pushState.mock.calls).toEqual([[null, '', `/community?topic=${TOPIC_ID}`]]);
  });
});

describe('the tag or category the list is narrowed to', () => {
  it('is kept by a link to somewhere else on the board', () => {
    searchParams.current = new URLSearchParams('tag=flexi');

    render(<BoardLink to={{ topicId: TOPIC_ID }}>Flexi discs</BoardLink>);

    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      `/community?topic=${TOPIC_ID}&tag=flexi`
    );
  });

  it('is kept by going somewhere else, and dropped by asking for none', () => {
    searchParams.current = new URLSearchParams('tag=flexi');
    const { result } = renderHook(() => useBoardLocation());

    result.current.go({ view: 'held' });
    result.current.go({ topicId: TOPIC_ID, pick: null });

    expect(pushState.mock.calls.map(([, , href]) => href)).toEqual([
      '/community?view=held&tag=flexi',
      `/community?topic=${TOPIC_ID}`,
    ]);
  });
});

describe('BoardLink', () => {
  it('is a real link to the place, for a click before the page is ready', () => {
    render(<BoardLink to={{ topicId: TOPIC_ID }}>Flexi discs</BoardLink>);

    expect(screen.getByRole('link', { name: 'Flexi discs' })).toHaveAttribute(
      'href',
      `/community?topic=${TOPIC_ID}`
    );
  });

  it('opens the place in the page on a plain click', async () => {
    render(<BoardLink to={{ view: 'announcements' }}>Announcements</BoardLink>);

    await userEvent.click(screen.getByRole('link', { name: 'Announcements' }));

    expect(pushState.mock.calls).toEqual([[null, '', '/community?view=announcements']]);
  });

  it('tells its caller once a plain click has opened the place', async () => {
    const onGo = vi.fn();
    render(
      <BoardLink to={{ topicId: TOPIC_ID }} onGo={onGo}>
        Flexi discs
      </BoardLink>
    );

    await userEvent.click(screen.getByRole('link', { name: 'Flexi discs' }));

    expect(onGo).toHaveBeenCalledTimes(1);
  });

  it('leaves a modified click to the browser, so it opens in a new tab', async () => {
    const user = userEvent.setup();
    render(<BoardLink to={{ topicId: TOPIC_ID }}>Flexi discs</BoardLink>);
    const link = screen.getByRole('link', { name: 'Flexi discs' });
    // jsdom would try to navigate: the click is stopped here, after the link has seen it.
    link.addEventListener('click', (event) => event.preventDefault());

    await user.keyboard('{Meta>}');
    await user.click(link);
    await user.keyboard('{/Meta}');

    expect(pushState).not.toHaveBeenCalled();
  });

  it('marks the place the reader is at', () => {
    render(
      <BoardLink to={{ topicId: TOPIC_ID }} current>
        Flexi discs
      </BoardLink>
    );

    expect(screen.getByRole('link', { name: 'Flexi discs' })).toHaveAttribute(
      'aria-current',
      'true'
    );
  });
});
