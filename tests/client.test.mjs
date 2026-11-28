import test from 'node:test';
import assert from 'node:assert/strict';
import { createApiCatalogClient, createCatalogClient, CatalogApiError } from '@graph/api-client';

test('client encodes route segments and false filters without sending credentials', async () => {
  const calls = [];
  const client = createApiCatalogClient('https://catalog.example/api/v1/', async (url, init) => {
    calls.push({ url, init });
    return Response.json({ items: [] });
  });
  const abort = new AbortController();
  await client.resources(abort.signal);
  await client.categories('id', { showDisabled: false });
  await client.permissions('id', { permissionType: 'Application', adminConsentRequired: false });
  await client.detail('id', 'Test/Scope.Read', { q: 'read & write' });
  assert.equal(calls[0].url, 'https://catalog.example/api/v1/resources');
  assert.equal(calls[0].init.signal, abort.signal);
  assert.equal(calls[0].init.credentials, 'omit');
  assert.match(calls[1].url, /showDisabled=false$/);
  assert.match(calls[2].url, /permissionType=Application&adminConsentRequired=false$/);
  assert.match(calls[3].url, /Test%2FScope.Read\?q=read\+%26\+write$/);
});

test('client preserves Nest HTTP errors and rejects network errors', async () => {
  const client = createApiCatalogClient('/api/v1', async () => Response.json({ statusCode: 400, message: ['Invalid boolean'], error: 'Bad Request' }, { status: 400 }));
  await assert.rejects(client.resources(), err => err instanceof CatalogApiError && err.status === 400 && err.message === 'Invalid boolean');
  const textClient = createApiCatalogClient('/api/v1', async () => new Response('Unavailable', { status: 503, statusText: 'Service Unavailable' }));
  await assert.rejects(textClient.resources(), err => err.status === 503);
  const offline = createApiCatalogClient('/api/v1', async () => { throw new TypeError('Offline'); });
  await assert.rejects(offline.resources(), /Offline/);
});


test('client keeps HTTP status when an intermediary sends malformed JSON errors', async () => {
  for (const body of [null, {}, [], { message: 42 }, { message: [] }]) {
    const client = createApiCatalogClient('/api/v1', async () => Response.json(body, { status: 502, statusText: 'Bad Gateway' }));
    await assert.rejects(client.resources(), err => err instanceof CatalogApiError && err.status === 502 && err.message === 'Bad Gateway');
  }
});

test('keeps the original HTTP client factory as an alias', () => {
  assert.equal(createCatalogClient, createApiCatalogClient);
});

test('family lookup falls back only for the legacy Nest missing-route response', async () => {
  const abort = new AbortController();
  const calls = [];
  const pair = { category: 'a b', family: 'Shared' };
  const source = { importedAt: '2026-11-20T00:00:00.000Z' };
  const client = createApiCatalogClient('https://catalog.example/api/v1/', async (url, init) => {
    const { pathname, search } = new URL(url);
    calls.push(pathname + search);
    assert.equal(init.signal, abort.signal);
    if (pathname.endsWith('/families')) {
      return Response.json({ statusCode: 404, message: `Cannot GET ${pathname}${search}`, error: 'Not Found' }, { status: 404 });
    }
    return Response.json({ dataState: 'ready', source, items: [{ ...pair, definitions: [] }, pair] });
  });
  assert.deepEqual(await client.families('test', 'a b', abort.signal), { dataState: 'ready', source, items: [pair] });
  assert.deepEqual(calls, [
    '/api/v1/resources/test/families?category=a+b',
    '/api/v1/resources/test/permissions?category=a+b&showDisabled=true'
  ]);

  for (const [status, message] of [[404, 'Resource not found'], [403, 'Forbidden'], [503, 'Unavailable']]) {
    let requests = 0;
    const failing = createApiCatalogClient('/api/v1', async () => {
      requests++;
      return Response.json({ statusCode: status, message, error: 'Not Found' }, { status });
    });
    await assert.rejects(failing.families('test'), { status, message });
    assert.equal(requests, 1);
  }
  const offline = createApiCatalogClient('/api/v1', async () => { throw new TypeError('Offline'); });
  await assert.rejects(offline.families('test'), { name: 'TypeError', message: 'Offline' });
});

test('a cancelled family request cannot start a legacy fallback', async () => {
  const abort = new AbortController();
  let requests = 0;
  const client = createApiCatalogClient('/api/v1', async url => {
    requests++;
    abort.abort();
    return Response.json({ statusCode: 404, message: `Cannot GET ${url}`, error: 'Not Found' }, { status: 404 });
  });
  await assert.rejects(client.families('test', undefined, abort.signal), { name: 'AbortError' });
  assert.equal(requests, 1);
});
