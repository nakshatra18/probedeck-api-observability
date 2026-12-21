import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { startScheduler, stopScheduler } from '../src/worker/scheduler.js';

afterEach(() => stopScheduler());

describe('monitoring scheduler', () => {
  test('schedules five-second checks once and disables cron overlap', () => {
    let tick;
    const task = { stop: jest.fn() };
    const schedule = jest.fn((_expression, callback) => { tick = callback; return task; });
    const runChecks = jest.fn().mockResolvedValue({ claimed: 0, skippedOrFailed: 0 });

    expect(startScheduler({ schedule, runChecks })).toBe(task);
    expect(startScheduler({ schedule, runChecks })).toBe(task);
    expect(schedule).toHaveBeenCalledTimes(1);
    expect(schedule).toHaveBeenCalledWith('*/5 * * * * *', expect.any(Function), { noOverlap: true });
    expect(tick).toEqual(expect.any(Function));
  });

  test('does not run a second tick while the previous tick is still in flight', async () => {
    let tick;
    let release;
    const schedule = jest.fn((_expression, callback) => { tick = callback; return { stop: jest.fn() }; });
    const runChecks = jest.fn(() => new Promise((resolve) => { release = resolve; }));
    startScheduler({ schedule, runChecks });

    const firstTick = tick();
    await Promise.resolve();
    await tick();
    expect(runChecks).toHaveBeenCalledTimes(1);

    release();
    await firstTick;
    const nextTick = tick();
    await Promise.resolve();
    expect(runChecks).toHaveBeenCalledTimes(2);
    release();
    await nextTick;
  });

  test('reports a failed tick and permits a later tick to run', async () => {
    let tick;
    const schedule = jest.fn((_expression, callback) => { tick = callback; return { stop: jest.fn() }; });
    const runChecks = jest.fn().mockRejectedValueOnce(new Error('temporary database error')).mockResolvedValue({ claimed: 0 });
    const onError = jest.fn();
    startScheduler({ schedule, runChecks, onError });

    await tick();
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'temporary database error' }));
    await tick();
    expect(runChecks).toHaveBeenCalledTimes(2);
  });
});
