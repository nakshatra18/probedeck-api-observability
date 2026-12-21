import { app } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { startScheduler, stopScheduler } from './worker/scheduler.js';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function formatDatabaseError(error, uri = '') {
  let message = String(error?.message || error || 'Unknown database error');
  if (uri) message = message.split(uri).join('[redacted MongoDB URI]');
  message = message.replace(/mongodb(?:\+srv)?:\/\/[^\s"'`]+/gi, '[redacted MongoDB URI]');
  const name = error?.name || 'MongoDBError';
  const code = error?.code === undefined ? '' : ` (code: ${String(error.code)})`;
  return `MongoDB connection failed: ${name}: ${message}${code}`;
}

export async function startServer({
  appInstance = app,
  config = env,
  databaseConnect = connectDatabase,
  databaseDisconnect = disconnectDatabase,
  schedulerStart = startScheduler,
  schedulerStop = stopScheduler,
  logger = console,
} = {}) {
  let connectionAttempted = false;
  try {
    if (!config.mongoUri) {
      throw new Error('MONGODB_URI is not configured. Set it in server/.env before starting the API.');
    }
    connectionAttempted = true;
    await databaseConnect(config.mongoUri);
  } catch (error) {
    logger.error(formatDatabaseError(error, config.mongoUri));
    if (connectionAttempted) {
      try {
        await databaseDisconnect();
      } catch {}
    }
    throw error;
  }

  schedulerStart();
  logger.info('MongoDB Atlas connected; monitoring scheduler started.');

  const server = appInstance.listen(config.apiPort, '0.0.0.0', () => {
    logger.info(`API Sentinel API listening on port ${config.apiPort}.`);
  });

  async function shutdown(signal) {
    logger.info(`${signal} received; shutting down API Sentinel API.`);
    schedulerStop();
    server.close(async () => {
      await databaseDisconnect();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  return server;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    await startServer();
  } catch {
    process.exitCode = 1;
  }
}
