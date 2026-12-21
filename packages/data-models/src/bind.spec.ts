/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import mongoose from 'mongoose';

import { bindModels, boundModel } from './bind';
import { MODEL_DEFINITIONS } from './registry';

describe('bindModels', () => {
  it('registers every model on the connection, and on no other', () => {
    const connection = bindModels(mongoose.createConnection());

    expect(connection.modelNames()).toEqual(
      Object.values(MODEL_DEFINITIONS).map(({ name }) => name)
    );
    expect(mongoose.modelNames()).toEqual([]);
  });
});

describe('boundModel', () => {
  it('answers a model by the name the application calls it', () => {
    const connection = bindModels(mongoose.createConnection());

    expect(boundModel(connection, 'artistBioImage').collection.name).toBe(
      MODEL_DEFINITIONS.artistBioImage.collection
    );
  });
});
