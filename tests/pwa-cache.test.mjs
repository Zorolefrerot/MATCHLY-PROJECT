import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../shopflow/public/sw.js', import.meta.url), 'utf8');
const scope = 'https://example.test/app/';

function serviceWorker({ failInstall = false } = {}) {
  const listeners = {};
  const stores = new Map([
    ['shopflow-pwa-v18', new Map([[`${scope}index.html`, 'old shell']])],
    ['other-application', new Map()],
  ]);
  let skipped = false;
  let claimed = false;
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        async addAll(urls) {
          if (failInstall) throw new Error('offline');
          for (const url of urls) store.set(url, 'new shell');
        },
        async put(key, value) { store.set(key, value); },
      };
    },
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); },
    async match(key) {
      for (const store of stores.values()) if (store.has(key)) return store.get(key);
      return undefined;
    },
  };
  const self = {
    registration: { scope },
    location: new URL(scope),
    clients: { async claim() { claimed = true; } },
    async skipWaiting() { skipped = true; },
    addEventListener(name, handler) { listeners[name] = handler; },
  };
  vm.runInNewContext(source, { self, caches, URL, fetch: async () => { throw new Error('offline'); } });
  return { listeners, stores, get skipped() { return skipped; }, get claimed() { return claimed; } };
}

async function lifecycle(handler) {
  let work;
  handler({ waitUntil(promise) { work = promise; } });
  await work;
}

test('PWA installation updates its cache without touching other caches and serves the shell offline', async () => {
  const sw = serviceWorker();
  await lifecycle(sw.listeners.install);
  assert.equal(sw.skipped, true);
  assert.ok(sw.stores.has('shopflow-pwa-v19'));
  await lifecycle(sw.listeners.activate);
  assert.equal(sw.claimed, true);
  assert.equal(sw.stores.has('shopflow-pwa-v18'), false);
  assert.equal(sw.stores.has('other-application'), true);
  let response;
  sw.listeners.fetch({ request: { method: 'GET', url: scope, mode: 'navigate' }, respondWith(promise) { response = promise; } });
  assert.equal(await response, 'new shell');
});

test('failed PWA pre-cache does not activate the new version or delete the previous cache', async () => {
  const sw = serviceWorker({ failInstall: true });
  await assert.rejects(lifecycle(sw.listeners.install), /offline/);
  assert.equal(sw.skipped, false);
  assert.ok(sw.stores.has('shopflow-pwa-v18'));
});
