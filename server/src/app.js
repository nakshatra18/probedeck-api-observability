import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './config/env.js';
import { errorHandler } from './middleware/error-handler.js';
import { createAuthRouter } from './routes/auth.js';
import { healthRouter } from './routes/health.js';
import { createMonitorRouter } from './routes/monitors.js';
import { createOverviewRouter } from './routes/overview.js';

const clientDist = resolve(fileURLToPath(new URL('../..', import.meta.url)), 'client/dist');
const clientIndex = resolve(clientDist, 'index.html');

function clientCors(request, response, next) {
  const origin = request.get('origin');
  if (origin !== env.clientOrigin) return next();
  response.setHeader('Access-Control-Allow-Origin', env.clientOrigin);
  response.setHeader('Access-Control-Allow-Credentials', 'true');
  response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-CSRF-Token');
  response.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
  response.setHeader('Access-Control-Max-Age', '600');
  response.vary('Origin');
  if (request.method === 'OPTIONS') return response.status(204).end();
  return next();
}

export function createApp(dependencies = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(clientCors);
  app.use(cookieParser());
  app.use(express.json({ limit: '32kb' }));
  app.use('/api/health', healthRouter);
  app.use('/api/auth', createAuthRouter(dependencies));
  app.use('/api/monitors', createMonitorRouter(dependencies));
  app.use('/api', createOverviewRouter());
  if (env.nodeEnv === 'production') {
    app.use(express.static(clientDist, {
      index: false,
      setHeaders(response, filePath) {
        response.setHeader('Cache-Control', filePath.endsWith('/index.html') ? 'no-cache' : 'public, max-age=31536000, immutable');
      },
    }));
    app.use((request, response, next) => {
      if (request.path === '/api' || request.path.startsWith('/api/')) return next();
      if (!['GET', 'HEAD'].includes(request.method)) return next();
      return response.sendFile(clientIndex, (error) => { if (error) next(error); });
    });
  }
  app.use((_request, response) => response.status(404).json({ error: { message: 'Route not found.' } }));
  app.use(errorHandler);
  return app;
}

export const app = createApp();
