import { describe, expect, jest, test } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { CheckResult } from '../src/models/CheckResult.js';
import { Incident } from '../src/models/Incident.js';
import { Monitor } from '../src/models/Monitor.js';
import { resolvePublicTarget } from '../src/utils/ssrf-guard.js';
import { createSession, sampleMonitor, withCsrf } from './helpers.js';

const allowTestTarget = async () => ({ addresses: [{ address: '93.184.216.34', family: 4 }] });

describe('monitor CRUD and ownership', () => {
  test('creates, lists, searches, edits, pauses, resumes, and deletes a monitor', async () => {
    const app = createApp({ validateTarget: allowTestTarget, checkExecutor: jest.fn() });
    const session = await createSession(app);
    const created = await withCsrf(session.agent.post('/api/monitors').send(sampleMonitor()), session.csrfToken).expect(201);
    const id = created.body.monitor.id;
    expect(created.body.monitor.currentStatus).toBe('unknown');

    const list = await session.agent.get('/api/monitors?search=payments&status=all').expect(200);
    expect(list.body).toMatchObject({ total: 1, items: [{ id, name: 'Payments API' }] });
    await session.agent.get(`/api/monitors/${id}`).expect(200);
    await session.agent.get(`/api/monitors/${id}/history`).expect(200);

    const edited = await withCsrf(session.agent.patch(`/api/monitors/${id}`).send({ name: 'Billing API', intervalSeconds: 120 }), session.csrfToken).expect(200);
    expect(edited.body.monitor).toMatchObject({ name: 'Billing API', intervalSeconds: 120 });
    const paused = await withCsrf(session.agent.patch(`/api/monitors/${id}`).send({ isActive: false }), session.csrfToken).expect(200);
    expect(paused.body.monitor).toMatchObject({ isActive: false, currentStatus: 'paused' });
    const resumed = await withCsrf(session.agent.patch(`/api/monitors/${id}`).send({ isActive: true }), session.csrfToken).expect(200);
    expect(resumed.body.monitor).toMatchObject({ isActive: true, currentStatus: 'unknown' });

    await withCsrf(session.agent.delete(`/api/monitors/${id}`), session.csrfToken).expect(200);
    await session.agent.get(`/api/monitors/${id}`).expect(404);
  });

  test('monitor data and history cannot be read, edited, or deleted by another user', async () => {
    const app = createApp({ validateTarget: allowTestTarget });
    const owner = await createSession(app);
    const other = await createSession(app);
    const created = await withCsrf(owner.agent.post('/api/monitors').send(sampleMonitor()), owner.csrfToken).expect(201);
    const id = created.body.monitor.id;

    expect((await other.agent.get('/api/monitors').expect(200)).body.total).toBe(0);
    await other.agent.get(`/api/monitors/${id}`).expect(404);
    await other.agent.get(`/api/monitors/${id}/history`).expect(404);
    await withCsrf(other.agent.patch(`/api/monitors/${id}`).send({ name: 'Hijack' }), other.csrfToken).expect(404);
    await withCsrf(other.agent.delete(`/api/monitors/${id}`), other.csrfToken).expect(404);
    expect(await Monitor.countDocuments({ owner: owner.user.id })).toBe(1);
  });

  test('monitor deletion also removes only its own check history and incidents', async () => {
    const app = createApp({ validateTarget: allowTestTarget });
    const session = await createSession(app);
    const created = await withCsrf(session.agent.post('/api/monitors').send(sampleMonitor()), session.csrfToken).expect(201);
    await CheckResult.create({ owner: session.user.id, monitor: created.body.monitor.id, outcome: 'up' });
    await Incident.create({ owner: session.user.id, monitor: created.body.monitor.id });
    await withCsrf(session.agent.delete(`/api/monitors/${created.body.monitor.id}`), session.csrfToken).expect(200);
    expect(await CheckResult.countDocuments({ owner: session.user.id })).toBe(0);
    expect(await Incident.countDocuments({ owner: session.user.id })).toBe(0);
  });

  test('monitor creation rejects private and localhost destinations before persistence', async () => {
    const app = createApp({ validateTarget: resolvePublicTarget });
    const session = await createSession(app);
    await withCsrf(session.agent.post('/api/monitors').send(sampleMonitor({ url: 'http://127.0.0.1/admin' })), session.csrfToken).expect(400);
    await withCsrf(session.agent.post('/api/monitors').send(sampleMonitor({ url: 'http://localhost:8080/health' })), session.csrfToken).expect(400);
    expect(await Monitor.countDocuments({ owner: session.user.id })).toBe(0);
  });
});
