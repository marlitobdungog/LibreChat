import assert from 'node:assert/strict';
import test from 'node:test';
import { publicAddress, publicIPv4, website } from './playwright-public-policy.mjs';

test('accepts previously unknown public HTTP and HTTPS URLs', () => {
  assert.equal(website('https://example.com/first-time').href, 'https://example.com/first-time');
  assert.equal(website('http://www.iana.org/domains/reserved').hostname, 'www.iana.org');
});
test('rejects private ranges, loopback aliases, credentials, protocols and non-web ports', () => {
  for (const target of [
    'http://localhost', 'http://127.1', 'http://2130706433', 'http://[::1]',
    'http://[::ffff:192.168.0.1]', 'http://169.254.169.254', 'http://100.87.6.11',
    'http://172.31.0.2', 'http://10.0.0.1', 'http://192.168.0.1',
    'http://app.internal', 'http://mongodb', 'http://foo.localhost.',
    'http://login@example.com', 'http://example.com:8080',
    'file:///etc/hosts', 'data:text/plain,hello',
  ]) assert.throws(() => website(target), target);
  assert.equal(publicIPv4('192.0.2.2'), false);
  assert.equal(publicIPv4('224.0.0.1'), false);
});
test('validates DNS answers before use and fails on mixed or nonpublic results', async () => {
  assert.equal(await publicAddress('https://example.com', async (name) => {
    assert.equal(name, 'example.com.');
    return ['93.184.216.34'];
  }), '93.184.216.34');
  for (const addresses of [[], ['10.0.0.1'], ['93.184.216.34', '127.0.0.1']]) {
    await assert.rejects(publicAddress('https://example.com', async () => addresses));
  }
});
