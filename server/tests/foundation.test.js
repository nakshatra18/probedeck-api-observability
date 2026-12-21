import { describe, expect, test } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { CheckResult } from '../src/models/CheckResult.js';
import { Incident } from '../src/models/Incident.js';
import { HTTP_METHODS, Monitor } from '../src/models/Monitor.js';
import { User } from '../src/models/User.js';

describe('foundation and health API', () => {
  const app = createApp();

  test('liveness is independent of the database and identifies the service', async () => {
    const response = await request(app).get('/api/health/live').expect(200);
    expect(response.body).toEqual({ status: 'ok', service: 'api-sentinel-api' });
  });

  test('readiness reports the actual connected MongoDB test instance', async () => {
    const response = await request(app).get('/api/health/ready').expect(200);
    expect(response.body).toEqual({ status: 'ready', database: 'connected' });
  });

  test('allows credentialed CORS only for the configured client origin', async () => {
    const response = await request(app).get('/api/health/live').set('Origin', 'http://localhost:3000').expect(200);
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(response.headers['access-control-allow-credentials']).toBe('true');

    const preflight = await request(app).options('/api/auth/logout')
      .set('Origin', 'http://localhost:3000')
      .set('Access-Control-Request-Method', 'POST')
      .expect(204);
    expect(preflight.headers['access-control-allow-headers']).toContain('X-CSRF-Token');

    const untrusted = await request(app).get('/api/health/live').set('Origin', 'https://untrusted.example').expect(200);
    expect(untrusted.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('four core Mongoose models are separate collections; history is not embedded', () => {
    expect([User.modelName, Monitor.modelName, CheckResult.modelName, Incident.modelName]).toEqual(['User', 'Monitor', 'CheckResult', 'Incident']);
    expect(Monitor.schema.path('checkHistory')).toBeUndefined();
  });

  test('Monitor validates supported methods and interval boundaries', async () => {
    const owner = new mongoose.Types.ObjectId();
    const valid = new Monitor({ owner, name: 'Public API', url: 'https://example.com/health', method: 'HEAD', intervalSeconds: 30 });
    await expect(valid.validate()).resolves.toBeUndefined();
    expect(HTTP_METHODS).toContain('HEAD');
    const invalid = new Monitor({ owner, name: 'Invalid', url: 'https://example.com', method: 'TRACE', intervalSeconds: 5 });
    await expect(invalid.validate()).rejects.toBeInstanceOf(mongoose.Error.ValidationError);
  });

  test('incident collection has an enforced one-open-incident partial unique index', () => {
    const index = Incident.schema.indexes().find(([, options]) => options.name === 'one_open_incident_per_monitor');
    expect(index[1]).toMatchObject({ unique: true, partialFilterExpression: { status: 'open' } });
  });

  test('check results are indexed by monitor and timestamp', () => {
    expect(CheckResult.schema.indexes().some(([keys]) => keys.monitor === 1 && keys.checkedAt === -1)).toBe(true);
  });
});
