import { Router } from 'express';
import { CheckResult } from '../models/CheckResult.js';
import { Incident } from '../models/Incident.js';
import { validate } from '../middleware/validate.js';
import { authenticateRequest, requireCsrf } from '../middleware/auth.js';
import { createMonitorSchema, monitorQuerySchema, updateMonitorSchema } from '../schemas.js';
import { runMonitorCheck } from '../services/monitoring.js';
import { createMonitor, deleteMonitor, getMonitor, listMonitors, monitorHistory, updateMonitor } from '../services/monitors.js';

export function createMonitorRouter({ validateTarget, checkExecutor } = {}) {
  const router = Router();
  router.use(authenticateRequest);

  router.get('/', validate(monitorQuerySchema, 'query'), async (request, response, next) => {
    try { response.json(await listMonitors(request.user._id, request.validatedQuery)); }
    catch (error) { next(error); }
  });
  router.post('/', requireCsrf, validate(createMonitorSchema), async (request, response, next) => {
    try { response.status(201).json({ monitor: await createMonitor(request.user._id, request.body, { validateTarget }) }); }
    catch (error) { next(error); }
  });
  router.get('/:monitorId/history', async (request, response, next) => {
    try { response.json({ items: await monitorHistory(request.user._id, request.params.monitorId) }); }
    catch (error) { next(error); }
  });
  router.post('/:monitorId/check', requireCsrf, async (request, response, next) => {
    try {
      const result = await runMonitorCheck(request.params.monitorId, { ownerId: request.user._id, manual: true, executor: checkExecutor });
      response.json(result);
    } catch (error) { next(error); }
  });
  router.patch('/:monitorId', requireCsrf, validate(updateMonitorSchema), async (request, response, next) => {
    try { response.json({ monitor: await updateMonitor(request.user._id, request.params.monitorId, request.body, { validateTarget }) }); }
    catch (error) { next(error); }
  });
  router.delete('/:monitorId', requireCsrf, async (request, response, next) => {
    try { response.json(await deleteMonitor(request.user._id, request.params.monitorId)); }
    catch (error) { next(error); }
  });
  router.get('/:monitorId', async (request, response, next) => {
    try {
      const monitor = await getMonitor(request.user._id, request.params.monitorId);
      const [openIncidents, checks] = await Promise.all([
        Incident.countDocuments({ owner: request.user._id, monitor: request.params.monitorId, status: 'open' }),
        CheckResult.countDocuments({ owner: request.user._id, monitor: request.params.monitorId }),
      ]);
      response.json({ monitor, summary: { openIncidents, checksRecorded: checks } });
    } catch (error) { next(error); }
  });
  return router;
}
