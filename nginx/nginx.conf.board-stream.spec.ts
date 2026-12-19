/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { appLocations, CONFIG, directives, resolveLocation } from './nginx-conf-reader';

/**
 * The message board's event stream (docs/adr/0033) through nginx. CI's
 * end-to-end tests talk to the app directly, so only this spec and a smoke
 * after deploy see the location: a stream that nginx buffers, cuts or
 * counts against an address's ordinary connections fails without an error,
 * and the board falls back to polling.
 */

const STREAM_PATH = '/api/board/events';

const stream = resolveLocation(appLocations, STREAM_PATH);
const api = resolveLocation(appLocations, '/api/artists/search');

/** What the stream's location adds to the `/api/` location's directives. */
const STREAM_ONLY = [
  'limit_conn board_stream_per_ip 50;',
  'proxy_buffering off;',
  'proxy_read_timeout 90s;',
];

describe('nginx.conf board event stream', () => {
  it('serves the stream from its own exact-match location', () => {
    expect(stream).toMatchObject({ modifier: '=', pattern: STREAM_PATH });
  });

  it('defines a per-address zone for open streams', () => {
    expect(CONFIG).toMatch(/^limit_conn_zone \$binary_remote_addr zone=board_stream_per_ip:10m;$/m);
  });

  it('counts open streams in that zone alone, fifty to an address, so they use up none of its ordinary connections', () => {
    expect(directives(stream).filter((line) => line.startsWith('limit_conn '))).toEqual([
      'limit_conn board_stream_per_ip 50;',
    ]);
  });

  it('passes each event on as it is written', () => {
    expect(directives(stream)).toContain('proxy_buffering off;');
  });

  it('waits ninety seconds for the app to write, past three of its 25-second comments', () => {
    expect(directives(stream)).toContain('proxy_read_timeout 90s;');
  });

  it('otherwise proxies and limits the stream exactly like the /api/ location', () => {
    expect(directives(stream).filter((line) => !STREAM_ONLY.includes(line))).toEqual(
      directives(api)
    );
  });

  it.each(['/api/board/messages', '/api/board/topics', `${STREAM_PATH}/x`])(
    '%s stays in the general /api/ location',
    (path) => {
      expect(resolveLocation(appLocations, path)).toMatchObject({ modifier: '', pattern: '/api/' });
    }
  );
});
