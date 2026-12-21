import { z } from 'zod';
import { HTTP_METHODS } from './models/Monitor.js';

export const registerSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(72),
}).strict();

export const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(72),
}).strict();

export const profileUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  email: z.string().trim().email().max(254).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'Provide a name or email to update.');

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(72),
  newPassword: z.string().min(8).max(72),
}).strict().refine((value) => value.currentPassword !== value.newPassword, 'New password must differ from the current password.');

export const notificationSettingsSchema = z.object({
  emailNotificationsEnabled: z.boolean(),
  notificationEmail: z.union([z.string().trim().email().max(254), z.literal('')]),
  notifyOnDown: z.boolean(),
  notifyOnRecovery: z.boolean(),
  notifyOnPerformance: z.boolean(),
}).strict().refine((settings) => !settings.emailNotificationsEnabled || Boolean(settings.notificationEmail), {
  message: 'A valid recipient email is required when notifications are enabled.',
  path: ['notificationEmail'],
});

const monitorFields = {
  name: z.string().trim().min(1).max(120),
  url: z.string().trim().url().max(2048).refine((value) => /^https?:\/\//i.test(value), 'URL must use HTTP or HTTPS.'),
  method: z.enum(HTTP_METHODS),
  intervalSeconds: z.coerce.number().int().min(30).max(86400),
  timeoutMs: z.coerce.number().int().min(1000).max(30000),
  latencyThresholdMs: z.coerce.number().int().min(1).max(120000).default(1000),
  degradedAfterChecks: z.coerce.number().int().min(1).max(20).default(3),
};

export const createMonitorSchema = z.object(monitorFields).strict();
export const updateMonitorSchema = z.object({
  ...Object.fromEntries(Object.entries(monitorFields).map(([key, schema]) => [key, schema.optional()])),
  isActive: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one field is required.');

export const monitorQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.enum(['all', 'up', 'down', 'degraded', 'unknown', 'paused']).default('all'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).strict();

export const incidentQuerySchema = z.object({
  status: z.enum(['all', 'open', 'acknowledged', 'resolved']).default('all'),
  severity: z.enum(['all', 'low', 'medium', 'high', 'critical']).default('all'),
  monitorId: z.string().regex(/^[a-f\d]{24}$/i, 'Monitor id must be a valid identifier.').optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).strict();

export const analyticsQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(90).default(7),
  monitorId: z.string().regex(/^[a-f\d]{24}$/i, 'Monitor id must be a valid identifier.').optional(),
}).strict();
