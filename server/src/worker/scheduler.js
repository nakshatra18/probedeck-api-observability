import cron from 'node-cron';
import { runDueChecks } from '../services/monitoring.js';

let task;
let tickRunning = false;

export function startScheduler({
  onError = (error) => console.error('Monitoring scheduler tick failed:', error.name || 'Error'),
  schedule = cron.schedule,
  runChecks = runDueChecks,
} = {}) {
  if (task) return task;
  task = schedule('*/5 * * * * *', async () => {
    if (tickRunning) return;
    tickRunning = true;
    try { await runChecks(); }
    catch (error) { onError(error); }
    finally { tickRunning = false; }
  }, { noOverlap: true });
  return task;
}

export function stopScheduler() {
  task?.stop();
  task = undefined;
  tickRunning = false;
}
