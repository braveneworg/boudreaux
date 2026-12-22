/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

// public/sw.js is a plain script the browser runs as the service worker. Its
// spec lives here, not beside it: everything under public/ is served to the
// web. The worker is loaded into a scope of its own, with an in-memory Cache
// Storage and a network that answers what each test says.

const WORKER_SOURCE = readFileSync(resolve(import.meta.dirname, '../../../public/sw.js'), 'utf8');
const ORIGIN = 'https://fakefourrecords.com';

interface FakeRequest {
  method: string;
  url: string;
  mode: string;
}

type RequestLike = string | FakeRequest;

interface FakeCache {
  match: (request: RequestLike) => Promise<Response | undefined>;
  put: (request: RequestLike, response: Response) => Promise<void>;
  addAll: (urls: string[]) => Promise<void>;
}

interface FakeCacheStorage {
  open: (name: string) => Promise<FakeCache>;
  keys: () => Promise<string[]>;
  delete: (name: string) => Promise<boolean>;
  match: (request: RequestLike) => Promise<Response | undefined>;
}

type Network = (request: FakeRequest) => Promise<Response>;

interface ExtendableEvent {
  request?: FakeRequest;
  respondWith?: (answer: Promise<Response>) => void;
  waitUntil: (work: Promise<unknown>) => void;
}

/** Cache name → (URL → response), as a device holds it. */
type StoredCaches = Map<string, Map<string, Response>>;

const urlOf = (request: RequestLike): string =>
  new URL(typeof request === 'string' ? request : request.url, ORIGIN).href;

/** A stored response is handed out as a copy, as Cache Storage does. */
const copyOf = (entries: Map<string, Response>, request: RequestLike): Response | undefined =>
  entries.get(urlOf(request))?.clone();

const cacheStorageOver = (stored: StoredCaches): FakeCacheStorage => ({
  open: async (name) => {
    const entries = stored.get(name) ?? new Map<string, Response>();
    stored.set(name, entries);
    return {
      match: async (request) => copyOf(entries, request),
      put: async (request, response) => {
        entries.set(urlOf(request), response);
      },
      addAll: async (urls) => {
        for (const url of urls) entries.set(urlOf(url), new Response(`precached ${url}`));
      },
    };
  },
  keys: async () => [...stored.keys()],
  delete: async (name) => stored.delete(name),
  match: async (request) =>
    [...stored.values()].map((entries) => copyOf(entries, request)).find(Boolean),
});

/** Starts the worker in a scope of its own and hands back its lifecycle. */
const startWorker = (
  network: Network,
  stored: StoredCaches = new Map()
): {
  install: () => Promise<void>;
  activate: () => Promise<void>;
  load: (path: string) => Promise<Response>;
} => {
  const listeners = new Map<string, (event: ExtendableEvent) => void>();
  const self = {
    addEventListener: (type: string, listener: (event: ExtendableEvent) => void) =>
      listeners.set(type, listener),
    skipWaiting: async () => undefined,
    clients: { claim: async () => undefined },
  };
  runInNewContext(WORKER_SOURCE, {
    self,
    caches: cacheStorageOver(stored),
    fetch: network,
    URL,
    Response,
  });

  const dispatch = (type: string, event: ExtendableEvent): void => {
    const listener = listeners.get(type);
    if (!listener) throw new Error(`the worker registers no ${type} listener`);
    listener(event);
  };

  const runLifecycleEvent = async (type: string): Promise<void> => {
    let work: Promise<unknown> = Promise.resolve();
    dispatch(type, {
      waitUntil: (given) => {
        work = given;
      },
    });
    await work;
  };

  const load = async (path: string): Promise<Response> => {
    let answer: Promise<Response> | undefined;
    dispatch('fetch', {
      request: { method: 'GET', url: `${ORIGIN}${path}`, mode: 'navigate' },
      respondWith: (given) => {
        answer = given;
      },
      waitUntil: () => undefined,
    });
    if (!answer) throw new Error(`the worker did not answer the page load of ${path}`);
    return answer;
  };

  return {
    install: () => runLifecycleEvent('install'),
    activate: () => runLifecycleEvent('activate'),
    load,
  };
};

const page = (body: string, status = 200): Response => new Response(body, { status });

/** A network that gives the next answer in the list, then fails as offline. */
const networkGiving = (...answers: Response[]): Network => {
  const left = [...answers];
  return async () => {
    const next = left.shift();
    if (!next) throw new TypeError('Failed to fetch');
    return next;
  };
};

describe('the service worker', () => {
  describe('loading a page', () => {
    it('gives the visitor the page the network sends', async () => {
      const worker = startWorker(networkGiving(page('the releases')));

      const answer = await worker.load('/releases');

      expect(answer.status).toBe(200);
      expect(await answer.text()).toBe('the releases');
    });

    it('gives the visitor an error page as the network sends it', async () => {
      const worker = startWorker(networkGiving(page('back shortly', 503)));

      const answer = await worker.load('/releases');

      expect(answer.status).toBe(503);
      expect(await answer.text()).toBe('back shortly');
    });
  });

  describe('offline', () => {
    it('serves the last copy of a page it loaded', async () => {
      const worker = startWorker(networkGiving(page('the releases')));
      await worker.load('/releases');

      const answer = await worker.load('/releases');

      expect(await answer.text()).toBe('the releases');
    });

    it('keeps the good copy when a later load was an error page', async () => {
      const worker = startWorker(networkGiving(page('the releases'), page('back shortly', 503)));
      await worker.load('/releases');
      await worker.load('/releases');

      const answer = await worker.load('/releases');

      expect(await answer.text()).toBe('the releases');
    });

    it('serves the offline page when it only ever loaded an error page', async () => {
      const worker = startWorker(networkGiving(page('back shortly', 503)));
      await worker.install();
      await worker.load('/releases');

      const answer = await worker.load('/releases');

      expect(await answer.text()).toBe('precached /offline');
    });
  });

  describe('updating from the worker before it', () => {
    it('serves no page the worker before it kept, and keeps the offline page', async () => {
      const stored: StoredCaches = new Map([
        ['ffi-runtime-v1', new Map([[`${ORIGIN}/releases`, page('back shortly', 503)]])],
      ]);
      const worker = startWorker(networkGiving(), stored);
      await worker.install();
      await worker.activate();

      const answer = await worker.load('/releases');

      expect(await answer.text()).toBe('precached /offline');
    });
  });
});
