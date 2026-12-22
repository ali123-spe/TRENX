import assert from 'node:assert/strict';
import test from 'node:test';
import { MemoryCache } from '../src/utils/cache.js';
import { buildCsv, sanitizeCsvCell } from '../src/utils/csv.js';
import { validatePublicHttpUrl } from '../src/services/scraper/urlExtractor.js';

test('sanitizeCsvCell neutralizes formula injection prefixes', () => {
  assert.equal(sanitizeCsvCell('=CMD|calc'), `"'=CMD|calc"`);
  assert.equal(sanitizeCsvCell('+1+1'), `"'+1+1"`);
  assert.equal(sanitizeCsvCell('@SUM(A1)'), `"'@SUM(A1)"`);
  assert.equal(sanitizeCsvCell('normal keyword'), `"normal keyword"`);
});

test('buildCsv formats header and rows safely', () => {
  const csv = buildCsv(['Keyword', 'Score'], [['seo tools', 95]]);
  assert.equal(csv, '"Keyword","Score"\r\n"seo tools","95"');
});

test('validatePublicHttpUrl blocks private and local SSRF targets', () => {
  assert.throws(() => validatePublicHttpUrl('http://localhost:8080/admin'));
  assert.throws(() => validatePublicHttpUrl('http://127.0.0.1/secret'));
  assert.throws(() => validatePublicHttpUrl('http://169.254.169.254/latest/meta-data'));
  assert.throws(() => validatePublicHttpUrl('file:///etc/passwd'));

  const valid = validatePublicHttpUrl('https://example.com/article');
  assert.equal(valid.hostname, 'example.com');
});

test('MemoryCache.coalesce deduplicates concurrent identical calls', async () => {
  const cache = new MemoryCache(60);
  let calls = 0;

  const factory = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 20));
    return { value: 42 };
  };

  const [a, b, c] = await Promise.all([
    cache.coalesce('same-key', factory),
    cache.coalesce('same-key', factory),
    cache.coalesce('same-key', factory),
  ]);

  assert.equal(calls, 1);
  assert.deepEqual(a, { value: 42 });
  assert.deepEqual(b, { value: 42 });
  assert.deepEqual(c, { value: 42 });
});
