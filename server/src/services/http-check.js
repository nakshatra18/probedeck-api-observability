import http from 'node:http';
import https from 'node:https';
import { performance } from 'node:perf_hooks';
import { isIP } from 'node:net';
import { resolvePublicTarget, UnsafeTargetError } from '../utils/ssrf-guard.js';

const MAX_REDIRECTS = 4;
const MAX_RESPONSE_BYTES = 64 * 1024;
const SUCCESS_STATUS_MIN = 200;
const SUCCESS_STATUS_MAX = 400;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

export class CheckExecutionError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'CheckExecutionError';
    this.code = code;
  }
}

export function requestOnce(url, method, address, timeoutMs) {
  return new Promise((resolve, reject) => {
    const transport = url.protocol === 'https:' ? https : http;
    const family = isIP(address);
    const req = transport.request(url, {
      method,
      headers: { 'user-agent': 'API-Sentinel/1.0', accept: '*/*', connection: 'close' },
      timeout: timeoutMs,
      maxHeaderSize: 16 * 1024,
      lookup(_hostname, options, callback) {
        if (options?.all) callback(null, [{ address, family }]);
        else callback(null, address, family);
      },
    }, (response) => {
      let received = 0;
      let oversized = false;
      response.on('data', (chunk) => {
        received += chunk.length;
        if (received > MAX_RESPONSE_BYTES && !oversized) {
          oversized = true;
          response.destroy(new CheckExecutionError('RESPONSE_TOO_LARGE', 'Response exceeded the configured size limit.'));
        }
      });
      response.on('error', (error) => reject(error));
      response.on('end', () => {
        if (oversized) return;
        resolve({ statusCode: response.statusCode || 0, location: response.headers.location || null });
      });
      response.resume();
    });
    req.on('timeout', () => req.destroy(new CheckExecutionError('TIMEOUT', 'Monitor request timed out.')));
    req.on('error', reject);
    req.end();
  });
}

function normalizeError(error) {
  if (error instanceof UnsafeTargetError) return { errorCode: 'URL_REJECTED', errorMessage: 'Destination rejected by SSRF protections.' };
  if (error?.code === 'TIMEOUT' || error?.code === 'ETIMEDOUT') return { errorCode: 'TIMEOUT', errorMessage: 'The endpoint timed out.' };
  if (error?.code === 'RESPONSE_TOO_LARGE') return { errorCode: 'RESPONSE_TOO_LARGE', errorMessage: 'Response exceeded the 64 KiB limit.' };
  if (error?.code === 'ENOTFOUND' || error?.code === 'EAI_AGAIN') return { errorCode: 'DNS_ERROR', errorMessage: 'The endpoint hostname could not be resolved.' };
  return { errorCode: 'CONNECTION_ERROR', errorMessage: 'The endpoint could not be reached.' };
}

export async function executeHttpCheck(monitor, options = {}) {
  const startedAt = performance.now();
  const timeoutMs = Math.min(Math.max(Number(monitor.timeoutMs) || 10000, 1000), 30000);
  const resolver = options.resolver;
  const request = options.requestOnce || requestOnce;
  let currentUrl = monitor.url;
  let method = monitor.method || 'GET';

  try {
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
      const elapsed = performance.now() - startedAt;
      const remaining = timeoutMs - elapsed;
      if (remaining <= 0) throw new CheckExecutionError('TIMEOUT', 'Monitor request timed out.');
      const target = await resolvePublicTarget(currentUrl, resolver);
      const response = await request(target.url, method, target.addresses[0].address, remaining);
      if (REDIRECTS.has(response.statusCode) && response.location) {
        if (redirects === MAX_REDIRECTS) throw new CheckExecutionError('TOO_MANY_REDIRECTS', 'Endpoint exceeded the redirect limit.');
        const nextUrl = new URL(response.location, target.url).toString();
        if (response.statusCode === 303 || ((response.statusCode === 301 || response.statusCode === 302) && method === 'POST')) method = 'GET';
        currentUrl = nextUrl;
        continue;
      }
      const responseTimeMs = Math.max(0, Math.round(performance.now() - startedAt));
      const outcome = response.statusCode >= SUCCESS_STATUS_MIN && response.statusCode < SUCCESS_STATUS_MAX ? 'up' : 'down';
      return {
        outcome,
        responseTimeMs,
        statusCode: response.statusCode,
        errorCode: outcome === 'up' ? null : 'HTTP_STATUS',
        errorMessage: outcome === 'up' ? null : `Endpoint returned HTTP ${response.statusCode}.`,
      };
    }
    throw new CheckExecutionError('TOO_MANY_REDIRECTS', 'Endpoint exceeded the redirect limit.');
  } catch (error) {
    const responseTimeMs = Math.max(0, Math.round(performance.now() - startedAt));
    return { outcome: 'down', responseTimeMs, statusCode: null, ...normalizeError(error) };
  }
}
