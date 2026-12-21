import { describe, expect, jest, test } from '@jest/globals';
import { connectDatabase } from '../src/config/database.js';
import { startServer } from '../src/server.js';

describe('API startup database readiness', () => {
  test('rejects an Atlas URI that still contains placeholders', async () => {
    await expect(connectDatabase('mongodb+srv://<username>:<password>@cluster.example.test/api'))
      .rejects.toThrow(/unfilled placeholder/);
  });

  test('does not listen or start the scheduler when database connection fails', async () => {
    const uri = 'mongodb+srv://atlas-user:private-password@cluster.example.test/api';
    const connectionError = Object.assign(new Error(`Authentication failed for ${uri}`), {
      name: 'MongoServerError',
      code: 8000,
    });
    const appInstance = { listen: jest.fn() };
    const databaseConnect = jest.fn().mockRejectedValue(connectionError);
    const databaseDisconnect = jest.fn().mockResolvedValue(undefined);
    const schedulerStart = jest.fn();
    const logger = { error: jest.fn(), info: jest.fn() };

    await expect(startServer({
      appInstance,
      config: { mongoUri: uri, apiPort: 4000 },
      databaseConnect,
      databaseDisconnect,
      schedulerStart,
      logger,
    })).rejects.toBe(connectionError);

    expect(appInstance.listen).not.toHaveBeenCalled();
    expect(schedulerStart).not.toHaveBeenCalled();
    expect(databaseDisconnect).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('MongoServerError'));
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('code: 8000'));
    const loggedError = logger.error.mock.calls[0][0];
    expect(loggedError).not.toContain('private-password');
    expect(loggedError).not.toContain(uri);
  });

  test('fails clearly when MONGODB_URI is missing', async () => {
    const appInstance = { listen: jest.fn() };
    const databaseConnect = jest.fn();
    const logger = { error: jest.fn(), info: jest.fn() };

    await expect(startServer({
      appInstance,
      config: { mongoUri: '', apiPort: 4000 },
      databaseConnect,
      logger,
    })).rejects.toThrow(/MONGODB_URI is not configured/);

    expect(databaseConnect).not.toHaveBeenCalled();
    expect(appInstance.listen).not.toHaveBeenCalled();
  });
});