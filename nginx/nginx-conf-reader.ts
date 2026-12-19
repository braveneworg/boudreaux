/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * Reads `nginx.conf` for the specs beside it: the config's text, the app
 * server's `location` blocks, and nginx's own rule for which location
 * answers a path. nginx itself is not asked; CI's `nginx-config` job runs
 * `nginx -t` on the same file.
 */

type LocationModifier = '' | '=' | '^~' | '~' | '~*';

export interface LocationBlock {
  body: string;
  modifier: LocationModifier;
  pattern: string;
}

const CONFIG_PATH = join(__dirname, 'nginx.conf');
export const CONFIG = readFileSync(CONFIG_PATH, 'utf8');

const LOCATION_MODIFIERS: readonly LocationModifier[] = ['=', '^~', '~', '~*'];

const isLocationModifier = (token: string): token is LocationModifier =>
  LOCATION_MODIFIERS.includes(token as LocationModifier);

const countOccurrences = (line: string, character: string): number =>
  line.split(character).length - 1;

/** `location [modifier] pattern {` → header parts, or undefined for any other line. */
const parseLocationHeader = (
  line: string
): Pick<LocationBlock, 'modifier' | 'pattern'> | undefined => {
  const tokens = line.trim().split(/\s+/);

  if (tokens[0] !== 'location' || tokens.at(-1) !== '{') {
    return undefined;
  }

  const [, second = '', third = ''] = tokens;

  return isLocationModifier(second)
    ? { modifier: second, pattern: third }
    : { modifier: '', pattern: second };
};

/** The `server { … }` block that serves the real app over HTTPS. */
const readAppServerBlock = (source: string): string => {
  const servers = source.split(/^server\s*\{/m).slice(1);
  const appServer = servers.find(
    (server) =>
      server.includes('listen 443 ssl;') && server.includes('server_name fakefourrecords.com')
  );

  if (appServer === undefined) {
    throw new Error(`No HTTPS app server block found in ${CONFIG_PATH}`);
  }

  return appServer;
};

/**
 * Line-oriented scan: a `location … {` line opens a block, brace depth tracks
 * nesting, and the block closes when depth returns to zero.
 */
const parseLocations = (serverBlock: string): LocationBlock[] => {
  const locations: LocationBlock[] = [];
  let open: { block: LocationBlock; depth: number } | undefined;

  for (const line of serverBlock.split('\n')) {
    if (open === undefined) {
      const header = parseLocationHeader(line);

      if (header !== undefined) {
        open = { block: { ...header, body: '' }, depth: 1 };
      }

      continue;
    }

    open.depth += countOccurrences(line, '{') - countOccurrences(line, '}');

    if (open.depth === 0) {
      locations.push(open.block);
      open = undefined;
    } else {
      open.block.body += `${line}\n`;
    }
  }

  return locations;
};

const isPrefixLocation = ({ modifier }: LocationBlock): boolean =>
  modifier === '' || modifier === '^~';

export const isRegexLocation = ({ modifier }: LocationBlock): boolean =>
  modifier === '~' || modifier === '~*';

/** nginx location regexes are PCRE; the ones in this file are JS-compatible. */
export const regexMatches = ({ modifier, pattern }: LocationBlock, path: string): boolean =>
  new RegExp(pattern, modifier === '~*' ? 'i' : '').test(path);

const longestPrefixMatch = (locations: LocationBlock[], path: string): LocationBlock | undefined =>
  locations
    .filter(isPrefixLocation)
    .filter(({ pattern }) => path.startsWith(pattern))
    .sort((a, b) => b.pattern.length - a.pattern.length)[0];

/**
 * Resolve `path` the way nginx picks a location: an exact `=` match wins; the
 * longest prefix wins outright when it is `^~`; otherwise the first matching
 * regex location (in file order) wins; else the longest prefix.
 */
export const resolveLocation = (
  locations: LocationBlock[],
  path: string
): LocationBlock | undefined => {
  const exact = locations.find(({ modifier, pattern }) => modifier === '=' && pattern === path);

  if (exact !== undefined) {
    return exact;
  }

  const prefix = longestPrefixMatch(locations, path);

  if (prefix?.modifier === '^~') {
    return prefix;
  }

  const regex = locations.filter(isRegexLocation).find((location) => regexMatches(location, path));

  return regex ?? prefix;
};

export const appLocations = parseLocations(readAppServerBlock(CONFIG));

/** Non-comment directive lines of a location body, trimmed. */
export const directives = (location: LocationBlock | undefined): string[] =>
  (location?.body ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));

export const limitReqLines = (location: LocationBlock | undefined): string[] =>
  directives(location).filter((line) => line.startsWith('limit_req '));

/** Every directive except the rate limit — what the two locations must share. */
export const proxyDirectives = (location: LocationBlock | undefined): string[] =>
  directives(location).filter((line) => !line.startsWith('limit_req '));
