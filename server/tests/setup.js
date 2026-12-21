import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll } from '@jest/globals';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
process.env.CLIENT_ORIGIN ||= 'http://localhost:3000';
process.env.JWT_SECRET ||= 'test-only-secret-that-is-at-least-thirty-two-characters';
process.env.COOKIE_SECURE = 'false';
process.env.COOKIE_SAME_SITE = 'lax';

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create({ instance: { dbName: 'api_sentinel_test' } });
  await mongoose.connect(mongoServer.getUri(), { autoIndex: true });
  await Promise.all(Object.values(mongoose.models).map((model) => model.createIndexes()));
}, 45_000);

afterEach(async () => {
  await Promise.all(Object.values(mongoose.models).map((model) => model.deleteMany({})));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer?.stop();
}, 15_000);
