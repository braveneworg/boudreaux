/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { fileShelf } from './file-shelf';

describe('fileShelf', () => {
  let folder: string;

  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), 'board-bot-shelf-'));
  });

  afterEach(async () => {
    await rm(folder, { recursive: true });
  });

  it('gives back what was put on it, to a later run as well', async () => {
    await fileShelf(folder).put('/media/a.jpg', { type: 'image/jpeg', body: Buffer.from('abc') });

    const kept = await fileShelf(folder).get('/media/a.jpg');

    expect(kept?.type).toBe('image/jpeg');
    expect(kept?.body.toString()).toBe('abc');
  });

  it('answers null for what is not there, before and after it is removed', async () => {
    const shelf = fileShelf(folder);
    await shelf.put('/media/a.jpg', { type: 'image/jpeg', body: Buffer.from('abc') });

    await shelf.remove('/media/a.jpg');
    await shelf.remove('/media/a.jpg');

    expect(await shelf.get('/media/a.jpg')).toBeNull();
    expect(await shelf.get('/media/b.jpg')).toBeNull();
  });

  it('never writes outside its folder, whatever the name', async () => {
    const shelf = fileShelf(path.join(folder, 'inside'));

    await shelf.put('/../../escaped', { type: 'text/plain', body: Buffer.from('x') });

    expect(await readdir(folder)).toEqual(['inside']);
    expect((await shelf.get('/../../escaped'))?.body.toString()).toBe('x');
  });
});
