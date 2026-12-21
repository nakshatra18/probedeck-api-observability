import { describe, expect, jest, test } from '@jest/globals';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { inspectSmtpConfiguration, notifyOwner, sendTestEmail, smtpTestMessage, verifySmtpConnection } from '../src/services/notifications.js';
import { createSession } from './helpers.js';

const smtp = {
  SMTP_HOST: 'smtp.gmail.com',
  SMTP_PORT: '587',
  SMTP_SECURE: 'false',
  SMTP_USER: 'smtp-user@example.test',
  SMTP_PASS: 'not-a-real-app-password',
  SMTP_FROM: 'smtp-user@example.test',
};

describe('monitor email notifications', () => {
  test('validates required Gmail SMTP variables without revealing values', () => {
    expect(inspectSmtpConfiguration(smtp)).toMatchObject({ configured: true, missingVariables: [], invalidVariables: [] });
    expect(inspectSmtpConfiguration({})).toMatchObject({
      configured: false,
      missingVariables: ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'],
    });
    expect(inspectSmtpConfiguration({ ...smtp, SMTP_PORT: '70000', SMTP_SECURE: 'maybe' })).toMatchObject({
      configured: false,
      invalidVariables: ['SMTP_PORT', 'SMTP_SECURE'],
    });
    expect(inspectSmtpConfiguration({
      ...smtp,
      SMTP_USER: 'your-address@gmail.com',
      SMTP_PASS: 'paste-your-app-password-here',
      SMTP_FROM: 'your-address@gmail.com',
    })).toMatchObject({ configured: false, invalidVariables: ['SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'] });
  });

  test('verifies a real SMTP transport handshake but does not send an email', async () => {
    const verify = jest.fn().mockResolvedValue(true);
    const sendMail = jest.fn();
    const transportFactory = jest.fn(() => ({ verify, sendMail }));
    const result = await verifySmtpConnection({ source: smtp, transportFactory, logger: { info: jest.fn(), error: jest.fn() } });
    expect(result).toEqual({ verified: true });
    expect(transportFactory).toHaveBeenCalledWith(expect.objectContaining({ host: 'smtp.gmail.com', port: 587, secure: false }));
    expect(verify).toHaveBeenCalledTimes(1);
    expect(sendMail).not.toHaveBeenCalled();
  });

  test('sends a DOWN message with failure evidence to the opted-in recipient', async () => {
    const session = await createSession(createApp());
    await User.findByIdAndUpdate(session.user.id, {
      emailNotificationsEnabled: true,
      notificationEmail: 'ops@example.test',
      notifyOnDown: true,
    });
    const sendMail = jest.fn().mockResolvedValue({ messageId: 'test-message-id' });
    const transportFactory = jest.fn(() => ({ sendMail }));
    const logger = { info: jest.fn(), error: jest.fn() };
    const monitor = { _id: 'monitor-test-id', name: 'Payments API', url: 'https://api.example.test/health', method: 'GET' };

    await expect(notifyOwner(session.user.id, 'down', {
      monitor,
      checkedAt: new Date('2026-01-02T03:04:05.000Z'),
      failureReason: 'The endpoint timed out.',
      check: { statusCode: 503, responseTimeMs: 900 },
    }, { source: smtp, transportFactory, logger })).resolves.toEqual({ sent: true });

    expect(transportFactory).toHaveBeenCalledWith(expect.objectContaining({ host: smtp.SMTP_HOST, port: 587, secure: false }));
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'ops@example.test',
      from: smtp.SMTP_FROM,
      subject: 'ProbeDeck alert: Payments API is down',
      text: expect.stringContaining('HTTP status: 503'),
    }));
    expect(logger.info).toHaveBeenCalledWith('ProbeDeck notification email sent.', { event: 'down', monitorId: 'monitor-test-id' });
  });

  test('skips disabled preferences and contains SMTP errors without logging secrets', async () => {
    const session = await createSession(createApp());
    const transportFactory = jest.fn(() => ({ sendMail: jest.fn().mockRejectedValue(Object.assign(new Error(`auth failed password=${smtp.SMTP_PASS}`), { code: 'EAUTH' })) }));
    const logger = { info: jest.fn(), error: jest.fn() };
    const monitor = { _id: 'monitor-test-id', name: 'Payments API', url: 'https://api.example.test/health', method: 'GET' };

    await expect(notifyOwner(session.user.id, 'down', { monitor, check: {} }, { source: smtp, transportFactory, logger }))
      .resolves.toEqual({ sent: false, reason: 'notifications_disabled' });
    expect(transportFactory).not.toHaveBeenCalled();

    await User.findByIdAndUpdate(session.user.id, {
      emailNotificationsEnabled: true,
      notificationEmail: 'ops@example.test',
    });
    await expect(notifyOwner(session.user.id, 'down', { monitor, check: {} }, { source: smtp, transportFactory, logger }))
      .resolves.toEqual({ sent: false, reason: 'delivery_failed' });
    expect(logger.error).toHaveBeenCalledWith('ProbeDeck notification email failed.', { event: 'down', name: 'Error', code: 'EAUTH' });
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain(smtp.SMTP_PASS);
  });

  test('does not throw when SMTP is not configured', async () => {
    const session = await createSession(createApp());
    await User.findByIdAndUpdate(session.user.id, { emailNotificationsEnabled: true, notificationEmail: 'ops@example.test' });
    const transportFactory = jest.fn();
    await expect(notifyOwner(session.user.id, 'performance', { monitor: { _id: 'm' }, check: {} }, {
      source: {}, transportFactory, logger: { info: jest.fn(), error: jest.fn() },
    })).resolves.toEqual({ sent: false, reason: 'smtp_not_configured' });
    expect(transportFactory).not.toHaveBeenCalled();
  });

  test('test email verifies SMTP then sends fixed content only to the configured recipient', async () => {
    const app = createApp();
    const session = await createSession(app);
    const otherSession = await createSession(app);
    await User.findByIdAndUpdate(session.user.id, { notificationEmail: 'ops@example.test' });
    await User.findByIdAndUpdate(otherSession.user.id, { notificationEmail: 'other-ops@example.test' });
    const verify = jest.fn().mockResolvedValue(true);
    const sendMail = jest.fn().mockResolvedValue({ messageId: 'mock-message' });
    const transportFactory = jest.fn(() => ({ verify, sendMail }));

    await expect(sendTestEmail(session.user.id, { source: smtp, transportFactory, logger: { info: jest.fn(), error: jest.fn() } }))
      .resolves.toEqual({ sent: true });
    expect(verify).toHaveBeenCalledTimes(1);
    expect(sendMail).toHaveBeenCalledWith({
      from: smtp.SMTP_FROM,
      to: 'ops@example.test',
      ...smtpTestMessage,
    });
    expect(sendMail.mock.calls[0][0].to).not.toBe('other-ops@example.test');
    expect(smtpTestMessage).toEqual({
      subject: 'ProbeDeck SMTP Configuration Test',
      text: 'Your ProbeDeck email notification service is configured successfully. This is a test email confirming that notification delivery is working.',
    });
  });

  test('test email reports verification failures without exposing SMTP values', async () => {
    const session = await createSession(createApp());
    await User.findByIdAndUpdate(session.user.id, { notificationEmail: 'ops@example.test' });
    const logger = { info: jest.fn(), error: jest.fn() };
    const transportFactory = jest.fn(() => ({ verify: jest.fn().mockRejectedValue(Object.assign(new Error(`auth failed password=${smtp.SMTP_PASS}`), { code: 'EAUTH' })), sendMail: jest.fn() }));

    await expect(sendTestEmail(session.user.id, { source: smtp, transportFactory, logger }))
      .resolves.toEqual({ sent: false, reason: 'delivery_failed' });
    expect(transportFactory.mock.results[0].value.sendMail).not.toHaveBeenCalled();
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain(smtp.SMTP_PASS);
  });

  test('test email refuses to send without a configured recipient', async () => {
    const session = await createSession(createApp());
    const transportFactory = jest.fn();
    await expect(sendTestEmail(session.user.id, {
      source: smtp,
      transportFactory,
      logger: { info: jest.fn(), error: jest.fn() },
    })).resolves.toEqual({ sent: false, reason: 'recipient_not_configured' });
    expect(transportFactory).not.toHaveBeenCalled();
  });
});