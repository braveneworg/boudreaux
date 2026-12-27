/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readOptions } from './options';

describe('readOptions', () => {
  it('fills a Docker board with 10,000 threads unless told otherwise', () => {
    expect(readOptions([])).toEqual({
      isLive: false,
      threads: 10_000,
      keepsBuild: false,
      films: false,
      isSure: false,
    });
  });

  it('reads each option', () => {
    expect(readOptions(['--threads', '88', '--keep-build', '--film'])).toMatchObject({
      threads: 88,
      keepsBuild: true,
      films: true,
    });
    expect(readOptions(['--live'])).toMatchObject({ isLive: true });
    expect(readOptions(['--yes'])).toMatchObject({ isSure: true });
  });

  it.each(['0', '-5', 'many', '10001', '1.5'])('refuses %s threads', (threads) => {
    expect(() => readOptions([`--threads=${threads}`])).toThrow('--threads');
  });

  it('passes over the dashes pnpm hands on', () => {
    expect(readOptions(['--', '--threads', '88']).threads).toBe(88);
  });

  it('refuses an option it does not know', () => {
    expect(() => readOptions(['--production'])).toThrow('--production');
  });

  it('never films the live board: a clip could show somebody’s name', () => {
    expect(() => readOptions(['--live', '--film'])).toThrow('--film');
  });

  it('never takes a live run as agreed to beforehand', () => {
    expect(() => readOptions(['--live', '--yes'])).toThrow('--yes');
  });
});
