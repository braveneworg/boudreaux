/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { inspect } from 'util';

import { parseMongoUri } from './mongo-uri';

describe('parseMongoUri', () => {
  it('should parse a standard MongoDB URI', () => {
    const uri = 'mongodb://user:pass@localhost:27017/mydb';
    const result = parseMongoUri(uri);

    expect(result).toEqual({
      uri,
      database: 'mydb',
    });
  });

  it('should parse a MongoDB+srv URI', () => {
    const uri = 'mongodb+srv://user:pass@cluster.mongodb.net/production';
    const result = parseMongoUri(uri);

    expect(result).toEqual({
      uri,
      database: 'production',
    });
  });

  it('should parse a URI with query parameters', () => {
    const uri = 'mongodb://user:pass@localhost:27017/mydb?retryWrites=true&w=majority';
    const result = parseMongoUri(uri);

    expect(result).toEqual({
      uri,
      database: 'mydb',
    });
  });

  it('should handle encoded special characters in URI', () => {
    const uri = 'mongodb+srv://user:%23Pass123@cluster.mongodb.net/mydb?retryWrites=true';
    const result = parseMongoUri(uri);

    expect(result).toEqual({
      uri,
      database: 'mydb',
    });
  });

  it('should throw error if database name is missing', () => {
    const uri = 'mongodb://user:pass@localhost:27017/';

    expect(() => parseMongoUri(uri)).toThrow('Database name not found in connection string');
  });

  it('should throw error for invalid URI', () => {
    const uri = 'not-a-valid-uri';

    expect(() => parseMongoUri(uri)).toThrow('Failed to parse MongoDB URI');
  });

  it('should handle URI without database', () => {
    const uri = 'mongodb://user:pass@localhost:27017';

    expect(() => parseMongoUri(uri)).toThrow('Database name not found in connection string');
  });

  // Node's URL error keeps the whole input, password included, and an
  // uncaught error is printed with its cause.
  it('should not carry the URI in the error it throws', () => {
    const uri = 'mongodb://user:pw-secret@h1:27017,h2:27017/mydb';
    const thrown = ((): unknown => {
      try {
        return parseMongoUri(uri);
      } catch (error) {
        return error;
      }
    })();

    expect(inspect(thrown, { depth: 5 })).not.toContain('pw-secret');
  });
});
