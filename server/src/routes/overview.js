import mongoose from 'mongoose';
import { Router } from 'express';
import { CheckResult } from '../models/CheckResult.js';
import { Incident } from '../models/Incident.js';
import { Monitor } from '../models/Monitor.js';
import { authenticateRequest, requireCsrf } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { analyticsQuerySchema, incidentQuerySchema } from '../schemas.js';
import { analyticsData, dashboardData } from '../services/analytics.js';
import { AppError } from '../utils/errors.js';

function escapeRegex(value) { return value.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&'); }

export function createOverviewRouter() {
  const router = Router();
  router.use(authenticateRequest);
  router.get('/dashboard', async (request, response, next) => {
    try { response.json(await dashboardData(request.user._id)); }
    catch (error) { next(error); }
  });
  router.get('/analytics', validate(analyticsQuerySchema, 'query'), async (request, response, next) => {
    try { response.json(await analyticsData(request.user._id, request.validatedQuery.days, request.validatedQuery.monitorId)); }
    catch (error) { next(error); }
  });
  router.get('/incidents', validate(incidentQuerySchema, 'query'), async (request, response, next) => {
    try {
      const { status, severity, monitorId, search, page, limit } = request.validatedQuery;
      const filter = { owner: request.user._id };
      if (status !== 'all') filter.status = status;
      if (severity !== 'all') filter.severity = severity;
      if (monitorId) filter.monitor = new mongoose.Types.ObjectId(monitorId);
      if (search) {
        const monitorIds = await Monitor.find({ owner: request.user._id, name: { $regex: escapeRegex(search), $options: 'i' } }).distinct('_id');
        filter.monitor = { $in: monitorIds };
      }
      const [items, total] = await Promise.all([
        Incident.find(filter).populate('monitor', 'name url currentStatus').sort({ startedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
        Incident.countDocuments(filter),
      ]);
      response.json({ items: items.map((incident) => ({
        id: String(incident._id), monitorId: String(incident.monitor?._id || incident.monitor),
        monitorName: incident.monitor?.name || 'Deleted monitor', monitorUrl: incident.monitor?.url || null,
        title: incident.title || `${incident.monitor?.name || 'Monitor'} incident`,
        description: incident.description || incident.summary,
        severity: incident.severity || 'high', status: incident.status,
        startedAt: incident.startedAt, acknowledgedAt: incident.acknowledgedAt,
        resolvedAt: incident.resolvedAt,
        durationMs: Math.max(0, (incident.resolvedAt || new Date()).getTime() - incident.startedAt.getTime()),
        summary: incident.summary,
      })), page, limit, total });
    } catch (error) { next(error); }
  });
  router.get('/incidents/:incidentId', async (request, response, next) => {
    try {
      if (!mongoose.isValidObjectId(request.params.incidentId)) throw new AppError(404, 'Incident not found.', 'INCIDENT_NOT_FOUND');
      const incident = await Incident.findOne({ _id: request.params.incidentId, owner: request.user._id })
        .populate('monitor', 'name url method currentStatus responseTimeMs lastCheckedAt').lean();
      if (!incident) throw new AppError(404, 'Incident not found.', 'INCIDENT_NOT_FOUND');
      const end = incident.resolvedAt || new Date();
      const checks = incident.monitor?._id ? await CheckResult.find({
        owner: request.user._id, monitor: incident.monitor._id,
        checkedAt: { $gte: incident.startedAt, $lte: end },
      }).sort({ checkedAt: -1 }).limit(20).lean() : [];
      response.json({
        incident: {
          id: String(incident._id), monitorId: String(incident.monitor?._id || incident.monitor),
          monitorName: incident.monitor?.name || 'Deleted monitor', monitorUrl: incident.monitor?.url || null,
          monitorMethod: incident.monitor?.method || null, currentMonitorStatus: incident.monitor?.currentStatus || null,
          title: incident.title || `${incident.monitor?.name || 'Monitor'} incident`,
          description: incident.description || incident.summary,
          severity: incident.severity || 'high', status: incident.status,
          startedAt: incident.startedAt, acknowledgedAt: incident.acknowledgedAt,
          resolvedAt: incident.resolvedAt,
          durationMs: Math.max(0, (incident.resolvedAt || new Date()).getTime() - incident.startedAt.getTime()),
          summary: incident.summary,
        },
        checks: checks.map((check) => ({
          id: String(check._id), checkedAt: check.checkedAt, outcome: check.outcome,
          responseTimeMs: check.responseTimeMs, statusCode: check.statusCode,
          errorCode: check.errorCode, errorMessage: check.errorMessage,
        })),
      });
    } catch (error) { next(error); }
  });
  router.post('/incidents/:incidentId/resolve', requireCsrf, async (request, response, next) => {
    try {
      const incident = await Incident.findOneAndUpdate({ _id: request.params.incidentId, owner: request.user._id, status: { $in: ['open', 'acknowledged'] } }, {
        $set: { status: 'resolved', resolvedAt: new Date() },
      }, { new: true });
      if (!incident) throw new AppError(404, 'Active incident not found.', 'INCIDENT_NOT_FOUND');
      response.json({ incident: { id: String(incident._id), status: incident.status, resolvedAt: incident.resolvedAt, durationMs: incident.resolvedAt.getTime() - incident.startedAt.getTime() } });
    } catch (error) { next(error); }
  });
  router.post('/incidents/:incidentId/acknowledge', requireCsrf, async (request, response, next) => {
    try {
      const incident = await Incident.findOneAndUpdate({ _id: request.params.incidentId, owner: request.user._id, status: 'open' }, {
        $set: { status: 'acknowledged', acknowledgedAt: new Date() },
      }, { new: true });
      if (!incident) throw new AppError(404, 'Open incident not found.', 'INCIDENT_NOT_FOUND');
      response.json({ incident: { id: String(incident._id), status: incident.status, acknowledgedAt: incident.acknowledgedAt } });
    } catch (error) { next(error); }
  });
  return router;
}
