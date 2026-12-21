import nodemailer from 'nodemailer';
import { User } from '../models/User.js';

const preferenceForEvent = {
  down: 'notifyOnDown',
  recovery: 'notifyOnRecovery',
  performance: 'notifyOnPerformance',
};

const smtpVariables = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'];
const TEST_SUBJECT = 'ProbeDeck SMTP Configuration Test';
const TEST_BODY = 'Your ProbeDeck email notification service is configured successfully. This is a test email confirming that notification delivery is working.';

export function inspectSmtpConfiguration(source = process.env) {
  const missingVariables = smtpVariables.filter((key) => !String(source[key] ?? '').trim());
  const host = source.SMTP_HOST?.trim();
  const user = source.SMTP_USER?.trim();
  const password = source.SMTP_PASS?.trim();
  const from = source.SMTP_FROM?.trim();
  const port = Number(source.SMTP_PORT);
  const secure = source.SMTP_SECURE?.trim().toLowerCase();
  const invalidVariables = new Set();
  if (source.SMTP_PORT && (!/^\d+$/.test(source.SMTP_PORT.trim()) || !Number.isInteger(port) || port < 1 || port > 65535)) invalidVariables.add('SMTP_PORT');
  if (source.SMTP_SECURE && !['true', 'false'].includes(secure)) invalidVariables.add('SMTP_SECURE');
  if (source.SMTP_FROM && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(from)) invalidVariables.add('SMTP_FROM');
  const placeholder = /^(?:your(?:[-_ ]|$)|replace(?:[-_ ]|$)|paste(?:[-_ ]|$)|<[^>]+>$)/i;
  for (const key of ['SMTP_USER', 'SMTP_PASS', 'SMTP_FROM']) {
    if (source[key] && placeholder.test(source[key].trim())) invalidVariables.add(key);
  }
  return {
    configured: missingVariables.length === 0 && invalidVariables.size === 0,
    missingVariables,
    invalidVariables: [...invalidVariables],
    ...(missingVariables.length === 0 && invalidVariables.size === 0 ? {
      transport: {
        host,
        port,
        secure: secure === 'true',
        auth: { user, pass: password },
        connectionTimeout: 5000,
        greetingTimeout: 5000,
        socketTimeout: 8000,
      },
      from,
    } : {}),
  };
}

function smtpConfigurationMessage(configuration) {
  const variables = [...configuration.missingVariables, ...configuration.invalidVariables];
  return variables.length
    ? `Configure valid values for these server environment variables: ${variables.join(', ')}.`
    : '';
}

function logSmtpFailure(logger, label, error, context = {}) {
  logger.error(label, {
    ...context,
    name: error?.name || 'Error',
    code: typeof error?.code === 'string' || typeof error?.code === 'number' ? error.code : undefined,
  });
}

export async function verifySmtpConnection({
  source = process.env,
  transportFactory = nodemailer.createTransport,
  logger = console,
} = {}) {
  const configuration = inspectSmtpConfiguration(source);
  if (!configuration.configured) {
    return { verified: false, reason: 'smtp_not_configured', missingVariables: configuration.missingVariables, invalidVariables: configuration.invalidVariables };
  }
  try {
    const transporter = transportFactory(configuration.transport);
    await transporter.verify();
    logger.info('ProbeDeck SMTP connection verified.');
    return { verified: true };
  } catch (error) {
    logSmtpFailure(logger, 'ProbeDeck SMTP connection verification failed.', error);
    return { verified: false, reason: 'verification_failed' };
  }
}

function readableDuration(milliseconds) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return minutes ? `${minutes}m ${remainingSeconds}s` : `${remainingSeconds}s`;
}

function messageFor(event, details) {
  const { monitor, checkedAt = new Date(), check = {} } = details;
  const timestamp = new Date(checkedAt).toISOString();
  const response = check.responseTimeMs == null ? 'Not available' : `${check.responseTimeMs} ms`;
  if (event === 'down') {
    return {
      subject: `ProbeDeck alert: ${monitor.name} is down`,
      text: [
        `${monitor.name} is reporting DOWN.`,
        `Endpoint: ${monitor.method} ${monitor.url}`,
        `Failure: ${details.failureReason || check.errorMessage || 'The endpoint is unavailable.'}`,
        `HTTP status: ${check.statusCode || 'Not available'}`,
        `Response time: ${response}`,
        `Detected: ${timestamp}`,
      ].join('\n'),
    };
  }
  if (event === 'recovery') {
    return {
      subject: `ProbeDeck recovery: ${monitor.name} is available`,
      text: [
        `${monitor.name} is available again.`,
        `Endpoint: ${monitor.method} ${monitor.url}`,
        `HTTP status: ${check.statusCode || 'Not available'}`,
        `Response time: ${response}`,
        `Recovered: ${timestamp}`,
        `Incident duration: ${details.incidentDurationMs == null ? 'Not available' : readableDuration(details.incidentDurationMs)}`,
      ].join('\n'),
    };
  }
  return {
    subject: `ProbeDeck performance warning: ${monitor.name} is degraded`,
    text: [
      `${monitor.name} exceeded its latency threshold.`,
      `Endpoint: ${monitor.method} ${monitor.url}`,
      `Response time: ${response}`,
      `Configured threshold: ${monitor.latencyThresholdMs} ms`,
      `Consecutive slow checks: ${monitor.consecutiveSlowChecks}`,
      `Detected: ${timestamp}`,
    ].join('\n'),
  };
}

export async function notifyOwner(ownerId, event, details, {
  source = process.env,
  transportFactory = nodemailer.createTransport,
  logger = console,
} = {}) {
  try {
    const user = await User.findById(ownerId).select('emailNotificationsEnabled notificationEmail notifyOnDown notifyOnRecovery notifyOnPerformance').lean();
    const preference = preferenceForEvent[event];
    if (!user?.emailNotificationsEnabled || !preference || !user[preference] || !user.notificationEmail) {
      return { sent: false, reason: 'notifications_disabled' };
    }
    const config = inspectSmtpConfiguration(source);
    if (!config.configured) {
      return { sent: false, reason: 'smtp_not_configured' };
    }
    const transporter = transportFactory(config.transport);
    const message = messageFor(event, details);
    await transporter.sendMail({ from: config.from, to: user.notificationEmail, ...message });
    logger.info('ProbeDeck notification email sent.', { event, monitorId: String(details.monitor._id) });
    return { sent: true };
  } catch (error) {
    logSmtpFailure(logger, 'ProbeDeck notification email failed.', error, { event });
    return { sent: false, reason: 'delivery_failed' };
  }
}

export async function sendTestEmail(ownerId, {
  source = process.env,
  transportFactory = nodemailer.createTransport,
  logger = console,
} = {}) {
  try {
    const user = await User.findById(ownerId).select('notificationEmail').lean();
    if (!user?.notificationEmail) return { sent: false, reason: 'recipient_not_configured' };
    const config = inspectSmtpConfiguration(source);
    if (!config.configured) {
      return {
        sent: false,
        reason: 'smtp_not_configured',
        missingVariables: config.missingVariables,
        invalidVariables: config.invalidVariables,
      };
    }
    const transporter = transportFactory(config.transport);
    await transporter.verify();
    await transporter.sendMail({ from: config.from, to: user.notificationEmail, subject: TEST_SUBJECT, text: TEST_BODY });
    logger.info('ProbeDeck SMTP test email sent.');
    return { sent: true };
  } catch (error) {
    logSmtpFailure(logger, 'ProbeDeck SMTP test email failed.', error);
    return { sent: false, reason: 'delivery_failed' };
  }
}

export const smtpTestMessage = Object.freeze({ subject: TEST_SUBJECT, text: TEST_BODY });
export { smtpConfigurationMessage };