import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: resolve(fileURLToPath(new URL('../..', import.meta.url)), '.env') });

function positiveInteger(value, fallback, name) {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) throw new Error(`${name} must be an integer between 1 and 65535.`);
  return parsed;
}

const productionPort = process.env.NODE_ENV === 'production';
const configuredPort = productionPort ? (process.env.PORT || process.env.API_PORT) : (process.env.API_PORT || process.env.PORT);
const portName = productionPort && process.env.PORT ? 'PORT' : 'API_PORT';

export const env = Object.freeze({
  nodeEnv: process.env.NODE_ENV || 'development',
  apiPort: positiveInteger(configuredPort, 4000, portName),
  mongoUri: process.env.MONGODB_URI || '',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:3000',
});
