import { describe, expect, test } from '@jest/globals';
import { createApp } from '../src/app.js';
import { CheckResult } from '../src/models/CheckResult.js';
import { Incident } from '../src/models/Incident.js';
import { Monitor } from '../src/models/Monitor.js';
import { createSession, sampleMonitor, withCsrf } from './helpers.js';

const allowTestTarget = async () => ({ addresses: [{ address: '93.184.216.34', family: 4 }] });

describe('dashboard and incident details', () => {
  const app = createApp({ validateTarget: allowTestTarget });

  test('dashboard distribution and recent activity use only persisted owner records', async () => {
    const owner = await createSession(app);
    const other = await createSession(app);
    const createMonitor = async (session, monitor) => {
      const response = await withCsrf(session.agent.post('/api/monitors').send(sampleMonitor(monitor)), session.csrfToken).expect(201);
      return response.body.monitor.id;
    };
    const upId = await createMonitor(owner, { name: 'Healthy' });
    const downId = await createMonitor(owner, { name: 'Unavailable', url: 'https://down.example.test/health' });
    const pausedId = await createMonitor(owner, { name: 'Paused', url: 'https://paused.example.test/health' });
    const otherId = await createMonitor(other, { name: 'Other owner' });
    await Monitor.findByIdAndUpdate(upId, { currentStatus: 'up' });
    await Monitor.findByIdAndUpdate(downId, { currentStatus: 'down' });
    await Monitor.findByIdAndUpdate(pausedId, { isActive: false, currentStatus: 'up' });
    const checkedAt = new Date();
    await CheckResult.create({ owner: owner.user.id, monitor: upId, checkedAt, outcome: 'up', responseTimeMs: 42, statusCode: 200 });
    await CheckResult.create({ owner: owner.user.id, monitor: downId, checkedAt: new Date(checkedAt.getTime() - 1000), outcome: 'down', responseTimeMs: 800, statusCode: 503, errorCode: 'HTTP_STATUS', errorMessage: 'Endpoint returned HTTP 503.' });
    await CheckResult.create({ owner: other.user.id, monitor: otherId, checkedAt, outcome: 'down', responseTimeMs: 300, statusCode: 500 });

    const { body } = await owner.agent.get('/api/dashboard').expect(200);
    expect(body.statusDistribution).toEqual({ up: 1, down: 1, degraded: 0, unknown: 0, paused: 1 });
    expect(body.recentActivity).toHaveLength(2);
    expect(body.recentActivity[0]).toMatchObject({ monitorName: 'Healthy', outcome: 'up', statusCode: 200, responseTimeMs: 42 });
    expect(body.recentActivity.map((item) => item.monitorName)).not.toContain('Other owner');
    expect(body.totals).toMatchObject({ monitors: 3, healthy: 1, down: 1, checksLast24Hours: 2, uptimePercentage: 50 });
  });

  test('empty dashboard emits zero distribution and no synthetic activity', async () => {
    const session = await createSession(app);
    const { body } = await session.agent.get('/api/dashboard').expect(200);
    expect(body.statusDistribution).toEqual({ up: 0, down: 0, degraded: 0, unknown: 0, paused: 0 });
    expect(body.recentActivity).toEqual([]);
  });

  test('analytics filters by owner, monitor, and period and reports real latency aggregates', async () => {
    const owner = await createSession(app);
    const other = await createSession(app);
    const ownMonitor = await withCsrf(owner.agent.post('/api/monitors').send(sampleMonitor()), owner.csrfToken).expect(201);
    const anotherMonitor = await withCsrf(owner.agent.post('/api/monitors').send(sampleMonitor({ name: 'Other endpoint', url: 'https://other.example.test/health' })), owner.csrfToken).expect(201);
    const foreignMonitor = await withCsrf(other.agent.post('/api/monitors').send(sampleMonitor()), other.csrfToken).expect(201);
    const monitorId = ownMonitor.body.monitor.id;
    const now = Date.now();
    const samples = [
      { monitor: monitorId, owner: owner.user.id, offset: 60_000, outcome: 'up', responseTimeMs: 100 },
      { monitor: monitorId, owner: owner.user.id, offset: 120_000, outcome: 'up', responseTimeMs: 200 },
      { monitor: monitorId, owner: owner.user.id, offset: 180_000, outcome: 'down', responseTimeMs: 1000 },
      { monitor: monitorId, owner: owner.user.id, offset: 25 * 60 * 60 * 1000, outcome: 'up', responseTimeMs: 50 },
      { monitor: anotherMonitor.body.monitor.id, owner: owner.user.id, offset: 60_000, outcome: 'down', responseTimeMs: 500 },
      { monitor: foreignMonitor.body.monitor.id, owner: other.user.id, offset: 60_000, outcome: 'up', responseTimeMs: 1 },
    ];
    await CheckResult.create(samples.map(({ monitor, owner: checkOwner, offset, outcome, responseTimeMs }) => ({
      monitor, owner: checkOwner, checkedAt: new Date(now - offset), outcome, responseTimeMs,
      statusCode: outcome === 'up' ? 200 : 503,
    })));

    const { body } = await owner.agent.get(`/api/analytics?days=1&monitorId=${monitorId}`).expect(200);
    expect(body).toMatchObject({
      periodDays: 1,
      monitorId,
      totalChecks: 3,
      successfulChecks: 2,
      failedChecks: 1,
      uptimePercentage: 66.67,
      averageResponseTimeMs: 433,
      minimumResponseTimeMs: 100,
      maximumResponseTimeMs: 1000,
      comparison: {
        previousPeriodDays: 1,
        uptimePercentage: 100,
        uptimeChangePercentagePoints: -33.33,
        averageResponseTimeMs: 50,
        averageResponseTimeChangeMs: 383,
      },
    });
    expect(body.p50ResponseTimeMs).toBeGreaterThanOrEqual(100);
    expect(body.p95ResponseTimeMs).toBeGreaterThanOrEqual(body.p50ResponseTimeMs);
    expect(body.p99ResponseTimeMs).toBeNull();
    expect(body.monitors).toHaveLength(1);
    expect(body.monitors[0]).toMatchObject({ monitorId, totalChecks: 3, uptimePercentage: 66.67 });
    expect(body.slowestEndpoints).toHaveLength(1);
    await owner.agent.get(`/api/analytics?days=7&monitorId=${foreignMonitor.body.monitor.id}`).expect(404);
    await owner.agent.get('/api/analytics?monitorId=not-an-id').expect(400);
  });

  test('analytics exposes P99 only after a sufficient latency sample', async () => {
    const session = await createSession(app);
    const created = await withCsrf(session.agent.post('/api/monitors').send(sampleMonitor()), session.csrfToken).expect(201);
    const checkedAt = Date.now();
    await CheckResult.insertMany(Array.from({ length: 100 }, (_, index) => ({
      owner: session.user.id,
      monitor: created.body.monitor.id,
      checkedAt: new Date(checkedAt - index * 1000),
      outcome: 'up',
      responseTimeMs: 40 + index,
      statusCode: 200,
    })));

    const { body } = await session.agent.get(`/api/analytics?days=1&monitorId=${created.body.monitor.id}`).expect(200);
    expect(body.totalChecks).toBe(100);
    expect(body.p50ResponseTimeMs).not.toBeNull();
    expect(body.p95ResponseTimeMs).not.toBeNull();
    expect(body.p99ResponseTimeMs).not.toBeNull();
    expect(body.p99ResponseTimeMs).toBeGreaterThanOrEqual(body.p95ResponseTimeMs);
    expect(body.monitors[0].p99ResponseTimeMs).not.toBeNull();
  });

  test('incident detail includes only related checks and returns 404 across owners', async () => {
    const owner = await createSession(app);
    const other = await createSession(app);
    const monitorResponse = await withCsrf(owner.agent.post('/api/monitors').send(sampleMonitor()), owner.csrfToken).expect(201);
    const monitorId = monitorResponse.body.monitor.id;
    const startedAt = new Date(Date.now() - 10_000);
    const incident = await Incident.create({ owner: owner.user.id, monitor: monitorId, status: 'open', startedAt, summary: 'Monitor returned HTTP 503.' });
    await CheckResult.create({ owner: owner.user.id, monitor: monitorId, checkedAt: new Date(), outcome: 'down', responseTimeMs: 55, statusCode: 503, errorCode: 'HTTP_STATUS', errorMessage: 'Endpoint returned HTTP 503.' });

    const { body } = await owner.agent.get(`/api/incidents/${incident.id}`).expect(200);
    expect(body.incident).toMatchObject({ id: String(incident.id), monitorId, status: 'open', monitorName: 'Payments API' });
    expect(body.checks).toHaveLength(1);
    expect(body.checks[0]).toMatchObject({ outcome: 'down', statusCode: 503, errorCode: 'HTTP_STATUS' });
    await other.agent.get(`/api/incidents/${incident.id}`).expect(404);
    await owner.agent.get('/api/incidents/not-an-object-id').expect(404);
  });

  test('acknowledges and resolves incidents with owner, CSRF, severity, and monitor filters', async () => {
    const owner = await createSession(app);
    const other = await createSession(app);
    const created = await withCsrf(owner.agent.post('/api/monitors').send(sampleMonitor()), owner.csrfToken).expect(201);
    const startedAt = new Date(Date.now() - 90_000);
    const incident = await Incident.create({
      owner: owner.user.id,
      monitor: created.body.monitor.id,
      title: 'Payments API is down',
      description: 'Endpoint returned HTTP 503.',
      severity: 'critical',
      status: 'open',
      startedAt,
      summary: 'Endpoint returned HTTP 503.',
    });

    await owner.agent.post(`/api/incidents/${incident.id}/acknowledge`).send({}).expect(403);
    const acknowledged = await withCsrf(owner.agent.post(`/api/incidents/${incident.id}/acknowledge`), owner.csrfToken).expect(200);
    expect(acknowledged.body.incident).toMatchObject({ id: String(incident.id), status: 'acknowledged' });
    await expect(Incident.create({ owner: owner.user.id, monitor: created.body.monitor.id, status: 'open' })).rejects.toMatchObject({ code: 11000 });

    const filtered = await owner.agent.get(`/api/incidents?status=acknowledged&severity=critical&monitorId=${created.body.monitor.id}`).expect(200);
    expect(filtered.body.items).toHaveLength(1);
    expect(filtered.body.items[0]).toMatchObject({
      title: 'Payments API is down',
      description: 'Endpoint returned HTTP 503.',
      severity: 'critical',
      status: 'acknowledged',
    });
    expect(filtered.body.items[0].durationMs).toBeGreaterThanOrEqual(90_000);
    const analytics = await owner.agent.get(`/api/analytics?days=1&monitorId=${created.body.monitor.id}`).expect(200);
    expect(analytics.body.incidents).toEqual({ open: 0, acknowledged: 1, resolved: 0 });
    await withCsrf(other.agent.post(`/api/incidents/${incident.id}/acknowledge`), other.csrfToken).expect(404);

    const resolved = await withCsrf(owner.agent.post(`/api/incidents/${incident.id}/resolve`), owner.csrfToken).expect(200);
    expect(resolved.body.incident).toMatchObject({ id: String(incident.id), status: 'resolved' });
    expect(resolved.body.incident.durationMs).toBeGreaterThanOrEqual(90_000);
  });
});
