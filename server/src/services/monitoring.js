import { randomUUID } from 'node:crypto';
import { CheckResult } from '../models/CheckResult.js';
import { Incident } from '../models/Incident.js';
import { Monitor } from '../models/Monitor.js';
import { AppError } from '../utils/errors.js';
import { executeHttpCheck } from './http-check.js';
import { notifyOwner } from './notifications.js';

function publicResult(result) {
  return {
    id: String(result._id), monitorId: String(result.monitor), outcome: result.outcome,
    checkedAt: result.checkedAt, responseTimeMs: result.responseTimeMs, statusCode: result.statusCode,
    errorCode: result.errorCode, errorMessage: result.errorMessage,
  };
}

export async function runMonitorCheck(monitorId, { ownerId, manual = false, executor = executeHttpCheck, notifier = notifyOwner } = {}) {
  const now = new Date();
  const leaseToken = randomUUID();
  const query = { _id: monitorId, $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }] };
  if (ownerId) query.owner = ownerId;
  if (!manual) {
    query.isActive = true;
    query.nextCheckAt = { $lte: now };
  }
  const claimed = await Monitor.findOneAndUpdate(query, {
    $set: { leaseToken, leaseUntil: new Date(now.getTime() + 45_000) },
  }, { new: true });
  if (!claimed) {
    const exists = await Monitor.exists({ _id: monitorId, ...(ownerId ? { owner: ownerId } : {}) });
    if (!exists) throw new AppError(404, 'Monitor not found.', 'MONITOR_NOT_FOUND');
    throw new AppError(409, 'A check is already running or the monitor is not due.', 'CHECK_UNAVAILABLE');
  }

  let check;
  try {
    check = await executor(claimed.toObject());
    const checkedAt = new Date();
    const previousStatus = claimed.currentStatus;
    const isSlow = check.outcome === 'up' && check.responseTimeMs !== null && check.responseTimeMs !== undefined
      && check.responseTimeMs > (claimed.latencyThresholdMs ?? 1000);
    const consecutiveSlowChecks = isSlow ? (claimed.consecutiveSlowChecks || 0) + 1 : 0;
    const nextStatus = check.outcome === 'down'
      ? 'down'
      : (isSlow && consecutiveSlowChecks >= (claimed.degradedAfterChecks ?? 3) ? 'degraded' : 'up');
    const failureReason = check.outcome === 'down' ? check.errorMessage || 'Endpoint is unhealthy.' : null;
    const history = await CheckResult.create({
      owner: claimed.owner,
      monitor: claimed._id,
      checkedAt,
      outcome: check.outcome,
      responseTimeMs: check.responseTimeMs,
      statusCode: check.statusCode,
      errorCode: check.errorCode,
      errorMessage: check.errorMessage,
    });

    const schedule = claimed.isActive ? new Date(checkedAt.getTime() + claimed.intervalSeconds * 1000) : null;
    const updated = await Monitor.findOneAndUpdate({ _id: claimed._id, leaseToken }, {
      $set: {
        currentStatus: nextStatus,
        consecutiveSlowChecks,
        lastCheckedAt: checkedAt,
        nextCheckAt: schedule,
        responseTimeMs: check.responseTimeMs,
        statusCode: check.statusCode,
        failureReason,
        leaseToken: null,
        leaseUntil: null,
      },
    }, { new: true });

    let notification;
    if (updated && ['up', 'degraded'].includes(previousStatus) && check.outcome === 'down') {
      try {
        await Incident.create({
          owner: claimed.owner,
          monitor: claimed._id,
          title: `${claimed.name} is down`,
          description: failureReason || 'Monitor became unhealthy.',
          severity: 'critical',
          status: 'open',
          startedAt: checkedAt,
          summary: failureReason || 'Monitor became unhealthy.',
        });
      } catch (error) {
        if (error?.code !== 11000) throw error;
      }
      notification = { event: 'down', details: { monitor: updated, check, checkedAt, failureReason } };
    } else if (updated && previousStatus === 'down' && check.outcome === 'up') {
      const activeStatuses = ['open', 'acknowledged'];
      const incident = await Incident.findOne({ monitor: claimed._id, owner: claimed.owner, status: { $in: activeStatuses } }).select('startedAt').lean();
      await Incident.findOneAndUpdate({ monitor: claimed._id, owner: claimed.owner, status: { $in: activeStatuses } }, {
        $set: { status: 'resolved', resolvedAt: checkedAt },
      });
      notification = { event: 'recovery', details: {
        monitor: updated, check, checkedAt,
        incidentDurationMs: incident ? Math.max(0, checkedAt.getTime() - incident.startedAt.getTime()) : null,
      } };
    } else if (updated && nextStatus === 'degraded' && previousStatus !== 'degraded') {
      notification = { event: 'performance', details: { monitor: updated, check, checkedAt } };
    }
    if (updated && notification) {
      try {
        await notifier(claimed.owner, notification.event, notification.details);
      } catch (error) {
        console.error('ProbeDeck notification dispatch failed.', { name: error?.name || 'Error' });
      }
    }
    return { monitor: updated, result: publicResult(history) };
  } catch (error) {
    await Monitor.updateOne({ _id: claimed._id, leaseToken }, { $set: { leaseToken: null, leaseUntil: null, nextCheckAt: new Date(Date.now() + 5_000) } });
    throw error;
  }
}

export async function runDueChecks({ limit = 25, executor = executeHttpCheck } = {}) {
  const now = new Date();
  const due = await Monitor.find({ isActive: true, nextCheckAt: { $lte: now } })
    .select('_id').sort({ nextCheckAt: 1 }).limit(limit).lean();
  const results = await Promise.allSettled(due.map(({ _id }) => runMonitorCheck(_id, { executor })));
  return {
    claimed: results.filter((item) => item.status === 'fulfilled').length,
    skippedOrFailed: results.filter((item) => item.status === 'rejected').length,
  };
}
