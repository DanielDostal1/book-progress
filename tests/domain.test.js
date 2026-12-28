import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../public/_worker.js';

test('only the old production address redirects, preserving paths and queries', () => {
  const env = { ASSETS: { fetch: request => new Response(request.url) } };
  const path = '/history?date=2026-12-28';
  const response = worker.fetch(new Request(`https://book-progress.pages.dev${path}`), env);
  assert.equal(response.status, 301);
  assert.equal(response.headers.get('location'), `https://books.danieldostal.sk${path}`);
  for (const host of ['books.danieldostal.sk', 'preview.book-progress.pages.dev']) {
    assert.equal(worker.fetch(new Request(`https://${host}/`), env).status, 200);
  }
});
