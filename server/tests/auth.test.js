import { describe, expect, jest, test } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { errorHandler } from '../src/middleware/error-handler.js';
import { User } from '../src/models/User.js';
import { verifyPassword } from '../src/services/passwords.js';
import { createSession, withCsrf } from './helpers.js';

const smtpConfig = {
  SMTP_HOST: 'smtp.gmail.com',
  SMTP_PORT: '587',
  SMTP_SECURE: 'false',
  SMTP_USER: 'smtp-user@example.test',
  SMTP_PASS: 'not-a-real-app-password',
  SMTP_FROM: 'smtp-user@example.test',
};

describe('authentication API', () => {
  const app = createApp();

  test('registration stores a bcrypt hash and issues an HTTP-only JWT cookie', async () => {
    const session = await createSession(app);
    const stored = await User.findById(session.user.id).select('+passwordHash');
    expect(stored.passwordHash).not.toBe(session.credentials.password);
    expect(await verifyPassword(session.credentials.password, stored.passwordHash)).toBe(true);
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$/);
    const cookie = session.setCookies.find((value) => value.startsWith('api_sentinel_session='));
    expect(cookie).toContain('HttpOnly');
    await session.agent.get('/api/auth/me').expect(200);
  });

  test('registration rejects duplicate email and malformed/weak credentials', async () => {
    const session = await createSession(app);
    await session.agent.post('/api/auth/register').send(session.credentials).expect(409);
    await request(app).post('/api/auth/register').send({ name: 'Weak', email: 'weak@example.test', password: 'short' }).expect(400);
  });

  test('registration reports missing JWT configuration before creating an account', async () => {
    const originalSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'replace-with-a-long-random-secret';
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const response = await request(app).post('/api/auth/register').send({
        name: 'New User',
        email: 'jwt-not-configured@example.test',
        password: 'a-valid-registration-password',
      }).expect(503);

      expect(response.body.error).toEqual({
        code: 'AUTH_NOT_CONFIGURED',
        message: 'Authentication is not configured. Set a random JWT_SECRET of at least 32 characters.',
      });
      expect(await User.exists({ email: 'jwt-not-configured@example.test' })).toBeNull();
      expect(errorLog).toHaveBeenCalledWith('API error:', expect.objectContaining({
        status: 503,
        code: 'AUTH_NOT_CONFIGURED',
        message: 'Authentication is not configured. Set a random JWT_SECRET of at least 32 characters.',
      }));
    } finally {
      errorLog.mockRestore();
      if (originalSecret === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = originalSecret;
    }
  });

  test('notification preferences require a valid recipient and authenticated CSRF write', async () => {
    const notificationApp = createApp({ smtpSource: smtpConfig });
    const session = await createSession(notificationApp);
    await session.agent.get('/api/auth/notifications').expect(200).then(({ body }) => {
      expect(body.settings).toMatchObject({ emailNotificationsEnabled: false, notificationEmail: '' });
      expect(body.smtp).toMatchObject({ configured: true, missingVariables: [], invalidVariables: [] });
    });
    await session.agent.patch('/api/auth/notifications').send({
      emailNotificationsEnabled: true,
      notificationEmail: 'not-an-email',
      notifyOnDown: true,
      notifyOnRecovery: true,
      notifyOnPerformance: true,
    }).set('x-csrf-token', session.csrfToken).expect(400);
    await session.agent.patch('/api/auth/notifications').send({
      emailNotificationsEnabled: true,
      notificationEmail: 'ALERTS@example.test',
      notifyOnDown: true,
      notifyOnRecovery: false,
      notifyOnPerformance: true,
    }).set('x-csrf-token', session.csrfToken).expect(200).then(({ body }) => {
      expect(body.settings).toMatchObject({
        emailNotificationsEnabled: true,
        notificationEmail: 'alerts@example.test',
        notifyOnDown: true,
        notifyOnRecovery: false,
        notifyOnPerformance: true,
      });
    });
    await request(notificationApp).get('/api/auth/notifications').expect(401);
  });

  test('test-email route requires session and CSRF, ignores requested recipients, and returns only send status', async () => {
    const testEmailSender = jest.fn().mockResolvedValue({ sent: true });
    const notificationApp = createApp({ smtpSource: smtpConfig, testEmailSender });
    const session = await createSession(notificationApp);
    await request(notificationApp).post('/api/auth/notifications/test').send({}).expect(401);
    await session.agent.post('/api/auth/notifications/test').send({ to: 'attacker@example.test' }).expect(403);
    const response = await withCsrf(session.agent.post('/api/auth/notifications/test').send({ to: 'attacker@example.test' }), session.csrfToken).expect(200);
    expect(response.body).toEqual({ sent: true });
    expect(testEmailSender).toHaveBeenCalledTimes(1);
    expect(String(testEmailSender.mock.calls[0][0])).toBe(session.user.id);
    expect(testEmailSender.mock.calls[0][1].source).toEqual(smtpConfig);
    expect(JSON.stringify(response.body)).not.toContain('smtp.gmail.com');
  });

  test('enabling notifications rejects incomplete SMTP config with variable names only', async () => {
    const notificationApp = createApp({ smtpSource: {} });
    const session = await createSession(notificationApp);
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const response = await withCsrf(session.agent.patch('/api/auth/notifications').send({
        emailNotificationsEnabled: true,
        notificationEmail: 'alerts@example.test',
        notifyOnDown: true,
        notifyOnRecovery: true,
        notifyOnPerformance: true,
      }), session.csrfToken).expect(503);
      expect(response.body.error.message).toContain('SMTP_HOST');
      expect(response.body.error.message).toContain('SMTP_PASS');
      expect(response.body.error.message).not.toContain('smtp.gmail.com');
      expect(await User.findById(session.user.id).select('emailNotificationsEnabled').lean()).toMatchObject({ emailNotificationsEnabled: false });
    } finally { errorLog.mockRestore(); }
  });

  test('test-email SMTP failures return a generic message, not provider details', async () => {
    const testEmailSender = jest.fn().mockResolvedValue({ sent: false, reason: 'delivery_failed' });
    const notificationApp = createApp({ smtpSource: smtpConfig, testEmailSender });
    const session = await createSession(notificationApp);
    await User.findByIdAndUpdate(session.user.id, { notificationEmail: 'alerts@example.test' });
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const response = await withCsrf(session.agent.post('/api/auth/notifications/test').send({}), session.csrfToken).expect(502);
      expect(response.body.error).toEqual({
        code: 'SMTP_DELIVERY_FAILED',
        message: 'Test email could not be delivered. Verify the Gmail App Password and SMTP settings; server logs contain a safe SMTP diagnostic.',
      });
    } finally { errorLog.mockRestore(); }
  });

  test('login rejects invalid credentials without disclosing which field failed', async () => {
    await createSession(app, { email: 'login@example.test' });
    const response = await request(app).post('/api/auth/login').send({ email: 'login@example.test', password: 'incorrect-password' }).expect(401);
    expect(response.body.error.message).toBe('Email or password is incorrect.');
    const login = await request(app).post('/api/auth/login').send({ email: 'login@example.test', password: 'correct-horse-battery-staple' }).expect(200);
    expect(login.body.user.email).toBe('login@example.test');
    expect(login.headers['set-cookie'].some((cookie) => cookie.startsWith('api_sentinel_session='))).toBe(true);
  });

  test('protected routes reject missing sessions and logout clears cookies', async () => {
    await request(app).get('/api/auth/me').expect(401);
    const session = await createSession(app);
    const response = await session.agent.post('/api/auth/logout').set('x-csrf-token', session.csrfToken).expect(200);
    expect(response.body).toEqual({ loggedOut: true });
    await session.agent.get('/api/auth/me').expect(401);
  });

  test('authenticated state-changing endpoints require the session CSRF token', async () => {
    const session = await createSession(app);
    await session.agent.post('/api/monitors').send({}).expect(403);
    await session.agent.patch('/api/auth/me').send({ name: 'No CSRF' }).expect(403);
  });

  test('profile editing validates fields, enforces unique email, and remains owner-authenticated', async () => {
    const session = await createSession(app);
    const other = await createSession(app, { email: 'other-profile@example.test' });
    await session.agent.patch('/api/auth/me').set('x-csrf-token', session.csrfToken).send({ name: 'Updated Name', email: 'UPDATED@example.test' }).expect(200)
      .then(({ body }) => expect(body.user).toMatchObject({ name: 'Updated Name', email: 'updated@example.test' }));
    await session.agent.patch('/api/auth/me').set('x-csrf-token', session.csrfToken).send({ email: other.user.email }).expect(409);
    await session.agent.patch('/api/auth/me').set('x-csrf-token', session.csrfToken).send({ name: '' }).expect(400);
  });

  test('password changes require the current password, hash the replacement, and rotate cookie CSRF', async () => {
    const session = await createSession(app);
    await session.agent.patch('/api/auth/password').set('x-csrf-token', session.csrfToken).send({ currentPassword: 'wrong-password', newPassword: 'a-different-long-password' }).expect(400);
    const changed = await session.agent.patch('/api/auth/password').set('x-csrf-token', session.csrfToken)
      .send({ currentPassword: session.credentials.password, newPassword: 'a-different-long-password' }).expect(200);
    expect(changed.body.passwordChanged).toBe(true);
    expect(changed.body.csrfToken).not.toBe(session.csrfToken);
    const stored = await User.findById(session.user.id).select('+passwordHash');
    expect(await verifyPassword('a-different-long-password', stored.passwordHash)).toBe(true);
    expect(await verifyPassword(session.credentials.password, stored.passwordHash)).toBe(false);
    await request(app).post('/api/auth/login').send({ email: session.credentials.email, password: 'a-different-long-password' }).expect(200);
  });
});

describe('safe API error logging', () => {
  test('shows development error details while redacting sensitive values', () => {
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
    const response = { headersSent: false, status: jest.fn().mockReturnThis(), json: jest.fn() };
    try {
      errorHandler(Object.assign(new Error('Request failed: "password":"private pass" token=abc123 Bearer eyJhbGci.eyJzdWI.signature mongodb+srv://db-user:db-pass@cluster.example/db'), {
        statusCode: 500,
        code: 'INTERNAL_ERROR',
      }), {}, response, jest.fn());

      const loggedDetails = errorLog.mock.calls[0][1];
      expect(loggedDetails.message).toContain('password":"[redacted]"');
      expect(loggedDetails.message).toContain('token=[redacted]');
      expect(loggedDetails.message).toContain('Bearer [redacted]');
      expect(loggedDetails.message).toContain('[redacted MongoDB URI]');
      expect(loggedDetails.message).not.toContain('private pass');
      expect(loggedDetails.message).not.toContain('abc123');
      expect(loggedDetails.message).not.toContain('db-pass');
      expect(response.status).toHaveBeenCalledWith(500);
      expect(response.json).toHaveBeenCalledWith({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.' } });
    } finally {
      errorLog.mockRestore();
      if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = originalNodeEnv;
    }
  });
});
