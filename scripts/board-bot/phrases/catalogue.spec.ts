/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ARTISTS, RECORDS, VIDEOS, artistLink, cataloguedBy } from './catalogue';

describe('the label’s catalogue', () => {
  it('holds what the site showed: nine artists, seven records and 31 videos', () => {
    expect([ARTISTS.length, RECORDS.length, VIDEOS.length]).toEqual([9, 7, 31]);
  });

  it('names nothing twice', () => {
    const names = [...ARTISTS, ...RECORDS, ...VIDEOS].map(({ name }) => name);

    expect(new Set(names).size).toBe(names.length);
  });

  it('gives every link as a page of the site', () => {
    const links = [...RECORDS, ...VIDEOS].map(({ link }) => link);

    expect(links.every((link) => link.startsWith('https://fakefourrecords.com/'))).toBe(true);
  });

  it('gives an artist’s page', () => {
    expect(artistLink('ceschi')).toBe('https://fakefourrecords.com/artists/ceschi');
  });
});

describe('cataloguedBy', () => {
  it('leaves out a video on the day before it came out', () => {
    const named = cataloguedBy(new Date('2026-09-16T23:59:59Z')).videos.map(({ name }) => name);

    expect(named).not.toContain('Nyquil');
    expect(named).toContain('Black Crown');
  });

  it('holds a video from the day after it came out', () => {
    const named = cataloguedBy(new Date('2026-09-18T00:00:00Z')).videos.map(({ name }) => name);

    expect(named).toContain('Nyquil');
  });

  it('leaves out a record that is not out', () => {
    const named = cataloguedBy(new Date('2026-01-15T00:00:00Z')).records.map(({ name }) => name);

    expect(named).not.toContain('Afterlife');
    expect(named).not.toContain('Such A High Horse');
    expect(named).toContain('As Dark As Today');
  });
});
