import { resolve4 } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

const blocked = new BlockList();
for (const [base, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) blocked.addSubnet(base, prefix, 'ipv4');

export function publicIPv4(ip) {
  return isIP(ip) === 4 && !blocked.check(ip, 'ipv4');
}

export function website(raw) {
  const url = new URL(raw);
  const host = url.hostname.replace(/\.$/, '');
  const publicName = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(host)
    && !/\.(?:arpa|example|internal|invalid|local|localhost|onion|test)$/.test(host)
    && host.length <= 253;
  if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password ||
      !(publicName || publicIPv4(host))) throw Error('Only public HTTP(S) websites on standard web ports are permitted');
  return url;
}

export async function publicAddress(raw, resolve = resolve4) {
  const { hostname } = website(raw);
  if (publicIPv4(hostname)) return hostname;
  // Absolute query avoids the resolver's internal DNS search suffixes.
  const addresses = await resolve(hostname.endsWith('.') ? hostname : hostname + '.');
  if (addresses.length === 0 || !addresses.every(publicIPv4)) throw Error('Non-public destination');
  return addresses[0];
}
