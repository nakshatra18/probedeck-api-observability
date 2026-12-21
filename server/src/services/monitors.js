import { CheckResult } from '../models/CheckResult.js';
import { Incident } from '../models/Incident.js';
import { Monitor } from '../models/Monitor.js';
import { AppError } from '../utils/errors.js';
import { resolvePublicTarget } from '../utils/ssrf-guard.js';

export function monitorView(monitor) {
  if (!monitor) return null;
  return {
    id: String(monitor._id), name: monitor.name, url: monitor.url, method: monitor.method,
    intervalSeconds: monitor.intervalSeconds, timeoutMs: monitor.timeoutMs,
    latencyThresholdMs: monitor.latencyThresholdMs ?? 1000,
    degradedAfterChecks: monitor.degradedAfterChecks ?? 3,
    consecutiveSlowChecks: monitor.consecutiveSlowChecks ?? 0, isActive: monitor.isActive,
    currentStatus: monitor.currentStatus, lastCheckedAt: monitor.lastCheckedAt,
    nextCheckAt: monitor.nextCheckAt, responseTimeMs: monitor.responseTimeMs,
    statusCode: monitor.statusCode, failureReason: monitor.failureReason,
    createdAt: monitor.createdAt, updatedAt: monitor.updatedAt,
  };
}

function escapeRegex(value) { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

async function verifyTarget(url, validateTarget) {
  try { await validateTarget(url); }
  catch (error) {
    if (error?.code === 'URL_REJECTED') throw new AppError(400, error.message, 'UNSAFE_URL');
    throw error;
  }
}

export async function createMonitor(ownerId, data, { validateTarget = resolvePublicTarget } = {}) {
  await verifyTarget(data.url, validateTarget);
  const monitor = await Monitor.create({ ...data, owner: ownerId, nextCheckAt: new Date(), currentStatus: 'unknown' });
  return monitorView(monitor);
}

export async function listMonitors(ownerId, query) {
  const filter = { owner: ownerId };
  if (query.search) filter.name = { $regex: escapeRegex(query.search), $options: 'i' };
  if (query.status === 'paused') filter.isActive = false;
  else if (query.status !== 'all') filter.currentStatus = query.status;
  const [items, total] = await Promise.all([
    Monitor.find(filter).sort({ updatedAt: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
    Monitor.countDocuments(filter),
  ]);
  return { items: items.map(monitorView), page: query.page, limit: query.limit, total };
}

export async function getMonitor(ownerId, monitorId) {
  const monitor = await Monitor.findOne({ _id: monitorId, owner: ownerId }).lean();
  if (!monitor) throw new AppError(404, 'Monitor not found.', 'MONITOR_NOT_FOUND');
  return monitorView(monitor);
}

export async function updateMonitor(ownerId, monitorId, updates, { validateTarget = resolvePublicTarget } = {}) {
  const current = await Monitor.findOne({ _id: monitorId, owner: ownerId });
  if (!current) throw new AppError(404, 'Monitor not found.', 'MONITOR_NOT_FOUND');
  const changes = { ...updates };
  if (changes.url) await verifyTarget(changes.url, validateTarget);
  if (typeof changes.isActive === 'boolean') {
    const activeIncident = changes.isActive ? await Incident.exists({
      monitor: current._id,
      owner: ownerId,
      status: { $in: ['open', 'acknowledged'] },
    }) : null;
    changes.nextCheckAt = changes.isActive ? new Date() : null;
    changes.currentStatus = changes.isActive ? (activeIncident ? 'down' : 'unknown') : 'paused';
    changes.failureReason = null;
    changes.consecutiveSlowChecks = 0;
  }
  Object.assign(current, changes);
  await current.save();
  return monitorView(current);
}

export async function deleteMonitor(ownerId, monitorId) {
  const deleted = await Monitor.findOneAndDelete({ _id: monitorId, owner: ownerId });
  if (!deleted) throw new AppError(404, 'Monitor not found.', 'MONITOR_NOT_FOUND');
  await Promise.all([
    CheckResult.deleteMany({ monitor: deleted._id, owner: ownerId }),
    Incident.deleteMany({ monitor: deleted._id, owner: ownerId }),
  ]);
  return { deleted: true, id: String(deleted._id) };
}

export async function monitorHistory(ownerId, monitorId, limit = 100) {
  const exists = await Monitor.exists({ _id: monitorId, owner: ownerId });
  if (!exists) throw new AppError(404, 'Monitor not found.', 'MONITOR_NOT_FOUND');
  const results = await CheckResult.find({ monitor: monitorId, owner: ownerId }).sort({ checkedAt: -1 }).limit(limit).lean();
  return results.map((result) => ({
    id: String(result._id), outcome: result.outcome, checkedAt: result.checkedAt,
    responseTimeMs: result.responseTimeMs, statusCode: result.statusCode,
    errorCode: result.errorCode, errorMessage: result.errorMessage,
  }));
}
