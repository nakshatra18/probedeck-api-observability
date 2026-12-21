import { describe, expect, jest, test } from '@jest/globals';
import { createServer } from 'node:http';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { CheckResult } from '../src/models/CheckResult.js';
import { Incident } from '../src/models/Incident.js';
import { Monitor } from '../src/models/Monitor.js';
import { executeHttpCheck, requestOnce } from '../src/services/http-check.js';
import { runMonitorCheck } from '../src/services/monitoring.js';
import { isPublicAddress, resolvePublicTarget } from '../src/utils/ssrf-guard.js';
import { createSession, sampleMonitor, withCsrf } from './helpers.js';

const allowTestTarget = async () => ({ addresses: [{ address: '93.184.216.34', family: 4 }] });

async function withLocalServer(handler, run) {
  const server = createServer(handler);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const url = new URL(`http://127.0.0.1:${server.address().port}/`);
  try { await run(url); }
  finally { await new Promise((resolve) => server.close(resolve)); }
}

describe('health checks, SSRF controls, incidents, and analytics', () => {
  test('only global unicast addresses are treated as public targets', () => {
    expect(isPublicAddress('93.184.216.34')).toBe(true);
    for (const address of ['127.0.0.1', '10.0.0.2', '172.16.1.2', '192.168.1.2', '169.254.169.254', '100.64.0.1', '::1', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1']) {
      expect(isPublicAddress(address)).toBe(false);
    }
  });

  test('rejects mixed public/private DNS answers and credential-bearing URLs', async () => {
    await expect(resolvePublicTarget('https://service.example/health', async () => [
      { address: '93.184.216.34', family: 4 }, { address: '10.0.0.4', family: 4 },
    ])).rejects.toMatchObject({ code: 'URL_REJECTED' });
    await expect(resolvePublicTarget('https://user:pass@example.com/')).rejects.toMatchObject({ code: 'URL_REJECTED' });
  });

  test('executes a timed request against the vetted IP and marks non-success statuses down', async () => {
    const requestOnce = jest.fn().mockResolvedValue({ statusCode: 503, location: null });
    const result = await executeHttpCheck({ url: 'https://api.example.com/health', method: 'HEAD', timeoutMs: 5000 }, {
      resolver: async () => [{ address: '93.184.216.34', family: 4 }], requestOnce,
    });
    expect(requestOnce).toHaveBeenCalledWith(expect.any(URL), 'HEAD', '93.184.216.34', expect.any(Number));
    expect(result).toMatchObject({ outcome: 'down', statusCode: 503, errorCode: 'HTTP_STATUS' });
    expect(result.responseTimeMs).toBeGreaterThanOrEqual(0);
  });

  test('aborts an endpoint that exceeds its configured request timeout', async () => {
    await withLocalServer((_request, response) => {
      setTimeout(() => response.end('late'), 150);
    }, async (url) => {
      await expect(requestOnce(url, 'GET', '127.0.0.1', 30)).rejects.toMatchObject({ code: 'TIMEOUT' });
    });
  });

  test('aborts a response body larger than the 64 KiB safety limit', async () => {
    await withLocalServer((_request, response) => {
      response.end(Buffer.alloc(65 * 1024, 'x'));
    }, async (url) => {
      await expect(requestOnce(url, 'GET', '127.0.0.1', 2000)).rejects.toMatchObject({ code: 'RESPONSE_TOO_LARGE' });
    });
  });

  test('follows a redirect only after resolving and validating its destination again', async () => {
    const resolver = jest.fn().mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
    const requestOnce = jest.fn().mockResolvedValue({ statusCode: 302, location: 'http://127.0.0.1/private' });
    const result = await executeHttpCheck({ url: 'https://api.example.com/health', method: 'GET', timeoutMs: 5000 }, { resolver, requestOnce });
    expect(result).toMatchObject({ outcome: 'down', errorCode: 'URL_REJECTED' });
    expect(requestOnce).toHaveBeenCalledTimes(1);
    expect(resolver).toHaveBeenCalledTimes(1);
  });

  test('manual checks persist history, open one incident on up-to-down, and resolve on recovery', async () => {
    const outcomes = [
      { outcome: 'up', responseTimeMs: 125, statusCode: 200 },
      { outcome: 'down', responseTimeMs: 900, statusCode: 503, errorCode: 'HTTP_STATUS', errorMessage: 'Endpoint returned HTTP 503.' },
      { outcome: 'down', responseTimeMs: 800, statusCode: 503, errorCode: 'HTTP_STATUS', errorMessage: 'Endpoint returned HTTP 503.' },
      { outcome: 'up', responseTimeMs: 145, statusCode: 200 },
    ];
    const app = createApp({ validateTarget: allowTestTarget, checkExecutor: jest.fn(async () => outcomes.shift()) });
    const session = await createSession(app);
    const created = await withCsrf(session.agent.post('/api/monitors').send(sampleMonitor()), session.csrfToken).expect(201);
    const id = created.body.monitor.id;

    for (let index = 0; index < 4; index += 1) await withCsrf(session.agent.post(`/api/monitors/${id}/check`), session.csrfToken).expect(200);
    expect(await CheckResult.countDocuments({ owner: session.user.id, monitor: id })).toBe(4);
    const incidents = await Incident.find({ owner: session.user.id, monitor: id }).lean();
    expect(incidents).toHaveLength(1);
    expect(incidents[0].status).toBe('resolved');
    expect(incidents[0].resolvedAt).toBeInstanceOf(Date);
    expect((await Monitor.findById(id)).currentStatus).toBe('up');
    expect((await session.agent.get('/api/monitors').expect(200)).body.items[0].responseTimeMs).toBe(145);
  });

  test('marks sustained slow successful checks degraded without changing availability outcomes', async () => {
    const outcomes = [
      { outcome: 'up', responseTimeMs: 1200, statusCode: 200 },
      { outcome: 'up', responseTimeMs: 1300, statusCode: 200 },
      { outcome: 'up', responseTimeMs: 1400, statusCode: 200 },
      { outcome: 'up', responseTimeMs: 120, statusCode: 200 },
      { outcome: 'down', responseTimeMs: 900, statusCode: 503, errorCode: 'HTTP_STATUS', errorMessage: 'Endpoint returned HTTP 503.' },
    ];
    const app = createApp({ validateTarget: allowTestTarget, checkExecutor: jest.fn(async () => outcomes.shift()) });
    const session = await createSession(app);
    const created = await withCsrf(session.agent.post('/api/monitors').send(sampleMonitor({ latencyThresholdMs: 1000, degradedAfterChecks: 3 })), session.csrfToken).expect(201);
    const id = created.body.monitor.id;

    for (let index = 0; index < 3; index += 1) {
      await withCsrf(session.agent.post(`/api/monitors/${id}/check`), session.csrfToken).expect(200);
      expect((await Monitor.findById(id)).currentStatus).toBe(index === 2 ? 'degraded' : 'up');
    }
    await withCsrf(session.agent.post(`/api/monitors/${id}/check`), session.csrfToken).expect(200);
    expect((await Monitor.findById(id)).currentStatus).toBe('up');
    await withCsrf(session.agent.post(`/api/monitors/${id}/check`), session.csrfToken).expect(200);

    const monitor = await Monitor.findById(id);
    expect(monitor.currentStatus).toBe('down');
    expect(monitor.consecutiveSlowChecks).toBe(0);
    const results = await CheckResult.find({ monitor: id }).sort({ checkedAt: 1 }).lean();
    expect(results.map((result) => result.outcome)).toEqual(['up', 'up', 'up', 'up', 'down']);
    const incidents = await Incident.find({ monitor: id });
    expect(incidents).toHaveLength(1);
    expect(incidents[0].status).toBe('open');
  });

  test('sends transition notifications once and does not let delivery errors stop recovery', async () => {
    const session = await createSession(createApp());
    const monitor = await Monitor.create({ ...sampleMonitor(), owner: session.user.id });
    const outcomes = [
      { outcome: 'up', responseTimeMs: 120, statusCode: 200 },
      { outcome: 'down', responseTimeMs: 900, statusCode: 503, errorCode: 'HTTP_STATUS', errorMessage: 'Endpoint returned HTTP 503.' },
      { outcome: 'down', responseTimeMs: 850, statusCode: 503, errorCode: 'HTTP_STATUS', errorMessage: 'Endpoint returned HTTP 503.' },
      { outcome: 'up', responseTimeMs: 140, statusCode: 200 },
    ];
    const notifier = jest.fn(async () => { throw new Error('test delivery failure'); });
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      for (let index = 0; index < outcomes.length; index += 1) {
        await runMonitorCheck(monitor._id, {
          ownerId: session.user.id,
          manual: true,
          executor: async () => outcomes[index],
          notifier,
        });
        if (index === 2) await Incident.updateMany({ monitor: monitor._id, status: 'open' }, { $set: { status: 'acknowledged', acknowledgedAt: new Date() } });
      }

      expect(notifier.mock.calls.map(([, event]) => event)).toEqual(['down', 'recovery']);
      expect((await Monitor.findById(monitor._id)).currentStatus).toBe('up');
      expect(await CheckResult.countDocuments({ monitor: monitor._id })).toBe(4);
      expect(await Incident.countDocuments({ monitor: monitor._id, status: 'resolved' })).toBe(1);
      expect(errorLog).toHaveBeenCalledTimes(2);
    } finally {
      errorLog.mockRestore();
    }
  });

  test('performance alerts fire once per degraded cycle and re-arm after latency recovers', async () => {
    const session = await createSession(createApp());
    const monitor = await Monitor.create({ ...sampleMonitor({ latencyThresholdMs: 100, degradedAfterChecks: 2 }), owner: session.user.id });
    const outcomes = [
      { outcome: 'up', responseTimeMs: 80, statusCode: 200 },
      { outcome: 'up', responseTimeMs: 150, statusCode: 200 },
      { outcome: 'up', responseTimeMs: 180, statusCode: 200 },
      { outcome: 'up', responseTimeMs: 220, statusCode: 200 },
      { outcome: 'up', responseTimeMs: 90, statusCode: 200 },
      { outcome: 'up', responseTimeMs: 130, statusCode: 200 },
      { outcome: 'up', responseTimeMs: 170, statusCode: 200 },
    ];
    const notifier = jest.fn().mockResolvedValue({ sent: true });
    for (const result of outcomes) {
      await runMonitorCheck(monitor._id, { ownerId: session.user.id, manual: true, executor: async () => result, notifier });
    }
    expect(notifier.mock.calls.map(([, event]) => event)).toEqual(['performance', 'performance']);
    expect((await Monitor.findById(monitor._id)).currentStatus).toBe('degraded');
    expect(await CheckResult.countDocuments({ monitor: monitor._id, outcome: 'up' })).toBe(outcomes.length);
  });

  test('resolves an active incident after a DOWN monitor is paused and resumed', async () => {
    const outcomes = [
      { outcome: 'up', responseTimeMs: 120, statusCode: 200 },
      { outcome: 'down', responseTimeMs: 900, statusCode: 503, errorCode: 'HTTP_STATUS', errorMessage: 'Endpoint returned HTTP 503.' },
      { outcome: 'up', responseTimeMs: 140, statusCode: 200 },
    ];
    const app = createApp({ validateTarget: allowTestTarget, checkExecutor: jest.fn(async () => outcomes.shift()) });
    const session = await createSession(app);
    const created = await withCsrf(session.agent.post('/api/monitors').send(sampleMonitor()), session.csrfToken).expect(201);
    const id = created.body.monitor.id;
    await withCsrf(session.agent.post(`/api/monitors/${id}/check`), session.csrfToken).expect(200);
    await withCsrf(session.agent.post(`/api/monitors/${id}/check`), session.csrfToken).expect(200);
    await withCsrf(session.agent.patch(`/api/monitors/${id}`).send({ isActive: false }), session.csrfToken).expect(200);
    await withCsrf(session.agent.patch(`/api/monitors/${id}`).send({ isActive: true }), session.csrfToken).expect(200);
    expect((await Monitor.findById(id)).currentStatus).toBe('down');
    await withCsrf(session.agent.post(`/api/monitors/${id}/check`), session.csrfToken).expect(200);
    expect((await Monitor.findById(id)).currentStatus).toBe('up');
    expect(await Incident.countDocuments({ monitor: id, status: 'resolved' })).toBe(1);
  });

  test('MongoDB lease prevents overlapping manual checks for one monitor', async () => {
    const app = createApp({ validateTarget: allowTestTarget });
    const session = await createSession(app);
    const created = await withCsrf(session.agent.post('/api/monitors').send(sampleMonitor()), session.csrfToken).expect(201);
    const monitor = await Monitor.findById(created.body.monitor.id);
    let release;
    const executor = () => new Promise((resolve) => { release = () => resolve({ outcome: 'up', responseTimeMs: 3, statusCode: 200 }); });
    const first = runMonitorCheck(monitor._id, { ownerId: session.user.id, manual: true, executor });
    for (let wait = 0; wait < 30 && !release; wait += 1) await new Promise((resolve) => setTimeout(resolve, 5));
    expect(release).toBeTruthy();
    await expect(runMonitorCheck(monitor._id, { ownerId: session.user.id, manual: true, executor })).rejects.toMatchObject({ statusCode: 409 });
    release();
    await expect(first).resolves.toMatchObject({ result: { outcome: 'up' } });
  });

  test('dashboard and analytics return empty/null metrics until actual checks exist', async () => {
    const app = createApp({ validateTarget: allowTestTarget });
    const session = await createSession(app);
    const dashboard = await session.agent.get('/api/dashboard').expect(200);
    expect(dashboard.body.totals).toMatchObject({ monitors: 0, healthy: 0, down: 0, uptimePercentage: null, averageResponseTimeMs: null, checksLast24Hours: 0 });
    expect(dashboard.body.responseTrend).toEqual([]);
    const analytics = await session.agent.get('/api/analytics?days=7').expect(200);
    expect(analytics.body).toMatchObject({ periodDays: 7, uptimePercentage: null, days: [], incidents: { open: 0, resolved: 0 } });
  });
});
