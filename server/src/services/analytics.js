import mongoose from 'mongoose';
import { CheckResult } from '../models/CheckResult.js';
import { Incident } from '../models/Incident.js';
import { Monitor } from '../models/Monitor.js';
import { AppError } from '../utils/errors.js';

export async function dashboardData(ownerId) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [totalMonitors, healthyMonitors, downMonitors, degradedMonitors, openIncidents, acknowledgedIncidents, checkStats, hourly, recentIncidents, monitors, statusRows, recentChecks] = await Promise.all([
    Monitor.countDocuments({ owner: ownerId }),
    Monitor.countDocuments({ owner: ownerId, currentStatus: 'up', isActive: true }),
    Monitor.countDocuments({ owner: ownerId, currentStatus: 'down', isActive: true }),
    Monitor.countDocuments({ owner: ownerId, currentStatus: 'degraded', isActive: true }),
    Incident.countDocuments({ owner: ownerId, status: 'open' }),
    Incident.countDocuments({ owner: ownerId, status: 'acknowledged' }),
    CheckResult.aggregate([
      { $match: { owner: ownerId, checkedAt: { $gte: since } } },
      { $group: { _id: null, checks: { $sum: 1 }, up: { $sum: { $cond: [{ $eq: ['$outcome', 'up'] }, 1, 0] } }, avgResponseTimeMs: { $avg: '$responseTimeMs' } } },
    ]),
    CheckResult.aggregate([
      { $match: { owner: ownerId, checkedAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%dT%H:00:00.000Z', date: '$checkedAt' } }, avgResponseTimeMs: { $avg: '$responseTimeMs' }, checks: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Incident.find({ owner: ownerId }).sort({ startedAt: -1 }).limit(6).populate('monitor', 'name url').lean(),
    Monitor.find({ owner: ownerId }).sort({ updatedAt: -1 }).limit(8).lean(),
    Monitor.aggregate([
      { $match: { owner: ownerId } },
      { $group: { _id: { $cond: [{ $eq: ['$isActive', false] }, 'paused', '$currentStatus'] }, count: { $sum: 1 } } },
    ]),
    CheckResult.find({ owner: ownerId }).sort({ checkedAt: -1 }).limit(8).populate('monitor', 'name url').lean(),
  ]);
  const stats = checkStats[0] || { checks: 0, up: 0, avgResponseTimeMs: null };
  const distribution = { up: 0, down: 0, degraded: 0, unknown: 0, paused: 0 };
  for (const row of statusRows) if (Object.hasOwn(distribution, row._id)) distribution[row._id] = row.count;
  return {
    totals: {
      monitors: totalMonitors, healthy: healthyMonitors, down: downMonitors,
      degraded: degradedMonitors, openIncidents, acknowledgedIncidents,
      uptimePercentage: stats.checks ? Math.round((stats.up / stats.checks) * 10000) / 100 : null,
      averageResponseTimeMs: stats.avgResponseTimeMs === null ? null : Math.round(stats.avgResponseTimeMs),
      checksLast24Hours: stats.checks,
    },
    statusDistribution: distribution,
    responseTrend: hourly.map((point) => ({ timestamp: point._id, averageResponseTimeMs: Math.round(point.avgResponseTimeMs), checks: point.checks })),
    recentActivity: recentChecks.map((check) => ({
      id: String(check._id), monitorId: String(check.monitor?._id || check.monitor),
      monitorName: check.monitor?.name || 'Deleted monitor', outcome: check.outcome,
      checkedAt: check.checkedAt, responseTimeMs: check.responseTimeMs, statusCode: check.statusCode,
      errorCode: check.errorCode, errorMessage: check.errorMessage,
    })),
    recentIncidents: recentIncidents.map((incident) => ({
      id: String(incident._id), monitorId: String(incident.monitor?._id || incident.monitor),
      monitorName: incident.monitor?.name || 'Deleted monitor', status: incident.status,
      startedAt: incident.startedAt, resolvedAt: incident.resolvedAt, summary: incident.summary,
    })),
    monitors: monitors.map((monitor) => ({
      id: String(monitor._id), name: monitor.name, url: monitor.url, method: monitor.method,
      currentStatus: monitor.isActive ? monitor.currentStatus : 'paused', isActive: monitor.isActive,
      responseTimeMs: monitor.responseTimeMs, lastCheckedAt: monitor.lastCheckedAt,
    })),
  };
}

export async function analyticsData(ownerId, days, monitorId) {
  const monitor = monitorId ? await Monitor.findOne({ _id: monitorId, owner: ownerId }).select('_id').lean() : null;
  if (monitorId && !monitor) throw new AppError(404, 'Monitor not found.', 'MONITOR_NOT_FOUND');

  const durationMs = days * 24 * 60 * 60 * 1000;
  const end = new Date();
  const start = new Date(end.getTime() - durationMs);
  const previousStart = new Date(start.getTime() - durationMs);
  const checkScope = { owner: ownerId, ...(monitor ? { monitor: new mongoose.Types.ObjectId(monitor._id) } : {}) };
  const checkMatch = (from, to) => ({ ...checkScope, checkedAt: { $gte: from, $lt: to } });
  const [summaryRows, latencyRows, previousRows, daily, monitorRows, incidentCounts] = await Promise.all([
    CheckResult.aggregate([
      { $match: checkMatch(start, end) },
      { $group: {
        _id: null,
        totalChecks: { $sum: 1 },
        successfulChecks: { $sum: { $cond: [{ $eq: ['$outcome', 'up'] }, 1, 0] } },
        failedChecks: { $sum: { $cond: [{ $eq: ['$outcome', 'down'] }, 1, 0] } },
        averageResponseTimeMs: { $avg: '$responseTimeMs' },
        minimumResponseTimeMs: { $min: '$responseTimeMs' },
        maximumResponseTimeMs: { $max: '$responseTimeMs' },
      } },
    ]),
    CheckResult.aggregate([
      { $match: { ...checkMatch(start, end), responseTimeMs: { $type: 'number' } } },
      { $group: {
        _id: null,
        samples: { $sum: 1 },
        percentiles: { $percentile: { input: '$responseTimeMs', p: [0.5, 0.95, 0.99], method: 'approximate' } },
      } },
    ]),
    CheckResult.aggregate([
      { $match: checkMatch(previousStart, start) },
      { $group: {
        _id: null,
        totalChecks: { $sum: 1 },
        successfulChecks: { $sum: { $cond: [{ $eq: ['$outcome', 'up'] }, 1, 0] } },
        averageResponseTimeMs: { $avg: '$responseTimeMs' },
      } },
    ]),
    CheckResult.aggregate([
      { $match: checkMatch(start, end) },
      { $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$checkedAt' } },
        checks: { $sum: 1 }, up: { $sum: { $cond: [{ $eq: ['$outcome', 'up'] }, 1, 0] } },
        averageResponseTimeMs: { $avg: '$responseTimeMs' },
      } },
      { $sort: { _id: 1 } },
    ]),
    CheckResult.aggregate([
      { $match: checkMatch(start, end) },
      { $group: {
        _id: '$monitor',
        totalChecks: { $sum: 1 },
        successfulChecks: { $sum: { $cond: [{ $eq: ['$outcome', 'up'] }, 1, 0] } },
        failedChecks: { $sum: { $cond: [{ $eq: ['$outcome', 'down'] }, 1, 0] } },
        averageResponseTimeMs: { $avg: '$responseTimeMs' },
        minimumResponseTimeMs: { $min: '$responseTimeMs' },
        maximumResponseTimeMs: { $max: '$responseTimeMs' },
        percentiles: { $percentile: { input: '$responseTimeMs', p: [0.5, 0.95, 0.99], method: 'approximate' } },
      } },
    ]),
    Incident.aggregate([
      { $match: { owner: ownerId, startedAt: { $gte: start, $lt: end }, ...(monitor ? { monitor: new mongoose.Types.ObjectId(monitor._id) } : {}) } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
  ]);
  const summary = summaryRows[0] || { totalChecks: 0, successfulChecks: 0, failedChecks: 0, averageResponseTimeMs: null, minimumResponseTimeMs: null, maximumResponseTimeMs: null };
  const latency = latencyRows[0];
  const previous = previousRows[0];
  const percentiles = latency?.percentiles || [];
  const uptimePercentage = summary.totalChecks ? Math.round((summary.successfulChecks / summary.totalChecks) * 10000) / 100 : null;
  const previousUptime = previous?.totalChecks ? Math.round((previous.successfulChecks / previous.totalChecks) * 10000) / 100 : null;
  const monitorIds = monitorRows.map((row) => row._id);
  const monitors = await Monitor.find({ owner: ownerId, _id: { $in: monitorIds } }).select('_id name url currentStatus latencyThresholdMs').lean();
  const monitorNames = new Map(monitors.map((item) => [String(item._id), item]));
  const perMonitor = monitorRows.map((row) => {
    const item = monitorNames.get(String(row._id));
    const values = row.percentiles || [];
    return {
      monitorId: String(row._id), name: item?.name || 'Deleted monitor', url: item?.url || null,
      currentStatus: item?.currentStatus || 'unknown', latencyThresholdMs: item?.latencyThresholdMs ?? 1000,
      totalChecks: row.totalChecks, successfulChecks: row.successfulChecks, failedChecks: row.failedChecks,
      uptimePercentage: row.totalChecks ? Math.round((row.successfulChecks / row.totalChecks) * 10000) / 100 : null,
      averageResponseTimeMs: row.averageResponseTimeMs === null ? null : Math.round(row.averageResponseTimeMs),
      minimumResponseTimeMs: row.minimumResponseTimeMs, maximumResponseTimeMs: row.maximumResponseTimeMs,
      p50ResponseTimeMs: values[0] ?? null, p95ResponseTimeMs: values[1] ?? null,
      p99ResponseTimeMs: values.length === 3 && row.totalChecks >= 100 ? values[2] : null,
    };
  });
  const incidents = {
    open: incidentCounts.find((item) => item._id === 'open')?.count || 0,
    acknowledged: incidentCounts.find((item) => item._id === 'acknowledged')?.count || 0,
    resolved: incidentCounts.find((item) => item._id === 'resolved')?.count || 0,
  };
  return {
    periodDays: days,
    monitorId: monitor ? String(monitor._id) : null,
    totalChecks: summary.totalChecks,
    successfulChecks: summary.successfulChecks,
    failedChecks: summary.failedChecks,
    uptimePercentage,
    availabilityPercentage: uptimePercentage,
    averageResponseTimeMs: summary.averageResponseTimeMs === null ? null : Math.round(summary.averageResponseTimeMs),
    minimumResponseTimeMs: summary.minimumResponseTimeMs,
    maximumResponseTimeMs: summary.maximumResponseTimeMs,
    p50ResponseTimeMs: percentiles[0] ?? null,
    p95ResponseTimeMs: percentiles[1] ?? null,
    p99ResponseTimeMs: latency?.samples >= 100 ? percentiles[2] ?? null : null,
    comparison: {
      previousPeriodDays: days,
      uptimePercentage: previousUptime,
      uptimeChangePercentagePoints: uptimePercentage === null || previousUptime === null ? null : Math.round((uptimePercentage - previousUptime) * 100) / 100,
      averageResponseTimeMs: previous?.averageResponseTimeMs == null ? null : Math.round(previous.averageResponseTimeMs),
      averageResponseTimeChangeMs: summary.averageResponseTimeMs == null || previous?.averageResponseTimeMs == null ? null : Math.round(summary.averageResponseTimeMs - previous.averageResponseTimeMs),
    },
    slowestEndpoints: [...perMonitor].filter((item) => item.averageResponseTimeMs !== null).sort((a, b) => b.averageResponseTimeMs - a.averageResponseTimeMs).slice(0, 5),
    fastestEndpoints: [...perMonitor].filter((item) => item.averageResponseTimeMs !== null).sort((a, b) => a.averageResponseTimeMs - b.averageResponseTimeMs).slice(0, 5),
    monitors: perMonitor,
    days: daily.map((row) => ({ date: row._id, checks: row.checks, up: row.up, uptimePercentage: Math.round((row.up / row.checks) * 10000) / 100, averageResponseTimeMs: row.averageResponseTimeMs === null ? null : Math.round(row.averageResponseTimeMs) })),
    incidents,
  };
}
