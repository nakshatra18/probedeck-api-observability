import { Router } from 'express';
import mongoose from 'mongoose';

export const healthRouter = Router();

healthRouter.get('/live', (_request, response) => {
  response.status(200).json({ status: 'ok', service: 'api-sentinel-api' });
});

healthRouter.get('/ready', (_request, response) => {
  const connected = mongoose.connection.readyState === 1;
  response.status(connected ? 200 : 503).json({
    status: connected ? 'ready' : 'not_ready',
    database: connected ? 'connected' : 'disconnected',
  });
});
