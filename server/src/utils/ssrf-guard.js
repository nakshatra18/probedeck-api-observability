import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import ipaddr from 'ipaddr.js';
import { AppError } from './errors.js';

const BLOCKED_HOSTS = new Set([
  'localhost', 'metadata', 'metadata.google.internal', 'metadata.azure.internal',
  'instance-data', 'instance-data.ec2.internal', '169.254.169.254', '100.100.100.200',
]);
const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.home.arpa', '.test', '.invalid'];
const DNS_TIMEOUT_MS = 5000;

export class UnsafeTargetError extends Error {
  constructor(message = 'The monitor destination is not a permitted public HTTP(S) target.') {
    super(message);
    this.name = 'UnsafeTargetError';
    this.code = 'URL_REJECTED';
  }
}

export function isPublicAddress(address) {
  try {
    let parsed = ipaddr.parse(address);
    if (parsed.kind() === 'ipv6' && parsed.isIPv4MappedAddress()) parsed = parsed.toIPv4Address();
    return parsed.range() === 'unicast';
  } catch {
    return false;
  }
}

export function parseMonitorUrl(rawUrl) {
  let url;
  try { url = new URL(rawUrl); } catch { throw new UnsafeTargetError('Monitor URL must be a valid absolute URL.'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new UnsafeTargetError('Only HTTP and HTTPS monitor URLs are allowed.');
  if (url.username || url.password) throw new UnsafeTargetError('Monitor URLs cannot contain credentials.');
  if (url.hash) url.hash = '';
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase().replace(/\.$/, '');
  if (!hostname || BLOCKED_HOSTS.has(hostname) || BLOCKED_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) {
    throw new UnsafeTargetError('Local, private, and metadata destinations are not allowed.');
  }
  if (url.port && (!/^\d+$/.test(url.port) || Number(url.port) < 1 || Number(url.port) > 65535)) {
    throw new UnsafeTargetError('Monitor URL contains an invalid port.');
  }
  return { url, hostname };
}

async function withTimeout(promise, timeoutMs) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new UnsafeTargetError('DNS resolution timed out.')), timeoutMs); }),
    ]);
  } finally { clearTimeout(timer); }
}

export async function resolvePublicTarget(rawUrl, resolver = lookup) {
  const { url, hostname } = parseMonitorUrl(rawUrl);
  const ipFamily = isIP(hostname);
  let records;
  try {
    records = ipFamily
      ? [{ address: hostname, family: ipFamily }]
      : await withTimeout(resolver(hostname, { all: true, verbatim: true }), DNS_TIMEOUT_MS);
  } catch (error) {
    if (error instanceof UnsafeTargetError) throw error;
    throw new UnsafeTargetError('Monitor hostname could not be resolved.');
  }
  if (!Array.isArray(records) || records.length === 0) throw new UnsafeTargetError('Monitor hostname has no DNS addresses.');
  if (records.some((record) => !isPublicAddress(record.address))) {
    throw new UnsafeTargetError('Monitor hostname resolves to a private or reserved network address.');
  }
  return { url, hostname, addresses: records.map(({ address, family }) => ({ address, family: family || isIP(address) })) };
}
