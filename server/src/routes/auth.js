import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { User } from '../models/User.js';
import { authenticateRequest, requireCsrf } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { changePasswordSchema, loginSchema, notificationSettingsSchema, profileUpdateSchema, registerSchema } from '../schemas.js';
import { AppError } from '../utils/errors.js';
import { clearSessionCookies, jwtSecret, setSessionCookies } from '../utils/session.js';
import { userView } from '../utils/user-view.js';
import { hashPassword, verifyPassword } from '../services/passwords.js';
import { inspectSmtpConfiguration, sendTestEmail, smtpConfigurationMessage } from '../services/notifications.js';

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { error: { message: 'Too many authentication attempts. Try again later.' } },
});

const notificationTestLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 3,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { error: { code: 'SMTP_TEST_RATE_LIMIT', message: 'Too many test emails. Try again later.' } },
});

function notificationView(user) {
  return {
    emailNotificationsEnabled: user.emailNotificationsEnabled,
    notificationEmail: user.notificationEmail,
    notifyOnDown: user.notifyOnDown,
    notifyOnRecovery: user.notifyOnRecovery,
    notifyOnPerformance: user.notifyOnPerformance,
  };
}

export function createAuthRouter({ testEmailSender = sendTestEmail, smtpSource = process.env } = {}) {
  const router = Router();
  router.get('/notifications', authenticateRequest, async (request, response, next) => {
    try {
      const user = await User.findById(request.user._id).select('emailNotificationsEnabled notificationEmail notifyOnDown notifyOnRecovery notifyOnPerformance').lean();
      if (!user) throw new AppError(401, 'Invalid session.', 'INVALID_SESSION');
      const smtp = inspectSmtpConfiguration(smtpSource);
      return response.json({ settings: notificationView(user), smtp: {
        configured: smtp.configured,
        missingVariables: smtp.missingVariables,
        invalidVariables: smtp.invalidVariables,
      } });
    } catch (error) { return next(error); }
  });
  router.patch('/notifications', authenticateRequest, requireCsrf, validate(notificationSettingsSchema), async (request, response, next) => {
    try {
      if (request.body.emailNotificationsEnabled) {
        const smtp = inspectSmtpConfiguration(smtpSource);
        if (!smtp.configured) {
          throw new AppError(503, `Email notifications are not configured. ${smtpConfigurationMessage(smtp)}`, 'SMTP_NOT_CONFIGURED');
        }
      }
      const settings = { ...request.body, notificationEmail: request.body.notificationEmail.toLowerCase() };
      const user = await User.findByIdAndUpdate(request.user._id, { $set: settings }, { new: true, runValidators: true });
      if (!user) throw new AppError(401, 'Invalid session.', 'INVALID_SESSION');
      const smtp = inspectSmtpConfiguration(smtpSource);
      return response.json({ settings: notificationView(user), smtp: {
        configured: smtp.configured,
        missingVariables: smtp.missingVariables,
        invalidVariables: smtp.invalidVariables,
      } });
    } catch (error) { return next(error); }
  });
  router.post('/notifications/test', authenticateRequest, requireCsrf, notificationTestLimiter, async (request, response, next) => {
    try {
      const result = await testEmailSender(request.user._id, { source: smtpSource });
      if (result.sent) return response.json({ sent: true });
      if (result.reason === 'recipient_not_configured') {
        throw new AppError(400, 'Set a notification recipient email in Settings before sending a test.', 'SMTP_RECIPIENT_REQUIRED');
      }
      if (result.reason === 'smtp_not_configured') {
        const smtp = { missingVariables: result.missingVariables || [], invalidVariables: result.invalidVariables || [] };
        throw new AppError(503, `Email delivery is not configured. ${smtpConfigurationMessage(smtp)}`, 'SMTP_NOT_CONFIGURED');
      }
      throw new AppError(502, 'Test email could not be delivered. Verify the Gmail App Password and SMTP settings; server logs contain a safe SMTP diagnostic.', 'SMTP_DELIVERY_FAILED');
    } catch (error) { return next(error); }
  });
  router.post('/register', authLimiter, validate(registerSchema), async (request, response, next) => {
    try {
      jwtSecret();
      const email = request.body.email.toLowerCase();
      if (await User.exists({ email })) throw new AppError(409, 'An account with that email already exists.', 'EMAIL_IN_USE');
      const passwordHash = await hashPassword(request.body.password);
      const user = await User.create({ name: request.body.name, email, passwordHash });
      const csrfToken = setSessionCookies(response, user._id);
      return response.status(201).json({ user: userView(user), csrfToken });
    } catch (error) {
      if (error?.code === 11000) return next(new AppError(409, 'An account with that email already exists.', 'EMAIL_IN_USE'));
      return next(error);
    }
  });
  router.post('/login', authLimiter, validate(loginSchema), async (request, response, next) => {
    try {
      const user = await User.findOne({ email: request.body.email.toLowerCase() }).select('+passwordHash');
      const valid = user && await verifyPassword(request.body.password, user.passwordHash);
      if (!valid) throw new AppError(401, 'Email or password is incorrect.', 'INVALID_CREDENTIALS');
      const csrfToken = setSessionCookies(response, user._id);
      return response.status(200).json({ user: userView(user), csrfToken });
    } catch (error) { return next(error); }
  });
  router.get('/me', authenticateRequest, (request, response) => response.json({ user: userView(request.user), csrfToken: request.auth.csrf }));
  router.patch('/me', authenticateRequest, requireCsrf, validate(profileUpdateSchema), async (request, response, next) => {
    try {
      const changes = { ...request.body };
      if (changes.email) changes.email = changes.email.toLowerCase();
      if (changes.email && await User.exists({ email: changes.email, _id: { $ne: request.user._id } })) {
        throw new AppError(409, 'An account with that email already exists.', 'EMAIL_IN_USE');
      }
      const user = await User.findByIdAndUpdate(request.user._id, { $set: changes }, { new: true, runValidators: true });
      if (!user) throw new AppError(401, 'Invalid session.', 'INVALID_SESSION');
      return response.json({ user: userView(user) });
    } catch (error) {
      if (error?.code === 11000) return next(new AppError(409, 'An account with that email already exists.', 'EMAIL_IN_USE'));
      return next(error);
    }
  });
  router.patch('/password', authenticateRequest, requireCsrf, validate(changePasswordSchema), async (request, response, next) => {
    try {
      const user = await User.findById(request.user._id).select('+passwordHash');
      if (!user || !await verifyPassword(request.body.currentPassword, user.passwordHash)) {
        throw new AppError(400, 'Current password is incorrect.', 'CURRENT_PASSWORD_INVALID');
      }
      user.passwordHash = await hashPassword(request.body.newPassword);
      await user.save();
      const csrfToken = setSessionCookies(response, user._id);
      return response.json({ passwordChanged: true, csrfToken });
    } catch (error) { return next(error); }
  });
  router.post('/logout', authenticateRequest, requireCsrf, (_request, response) => {
    clearSessionCookies(response);
    return response.status(200).json({ loggedOut: true });
  });
  return router;
}
