import request from 'supertest';

let sequence = 0;

export async function createSession(app, overrides = {}) {
  sequence += 1;
  const agent = request.agent(app);
  const credentials = {
    name: overrides.name || 'Test User',
    email: overrides.email || `user-${sequence}@example.test`,
    password: overrides.password || 'correct-horse-battery-staple',
  };
  const response = await agent.post('/api/auth/register').send(credentials).expect(201);
  return { agent, csrfToken: response.body.csrfToken, user: response.body.user, credentials, setCookies: response.headers['set-cookie'] || [] };
}

export function sampleMonitor(overrides = {}) {
  return {
    name: 'Payments API',
    url: 'https://api.example.com/health',
    method: 'GET',
    intervalSeconds: 60,
    timeoutMs: 5000,
    ...overrides,
  };
}

export function withCsrf(requestBuilder, token) {
  return requestBuilder.set('x-csrf-token', token);
}
