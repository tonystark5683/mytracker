/**
 * Starts the MyTracker API (Cycle 6). Env (backend/.env locally, Render's environment in production):
 * MONGODB_URI, MONGODB_DB, CLERK_SECRET_KEY, CLERK_PUBLISHABLE_KEY, PORT, API_URL (for the keep-awake ping).
 */
import 'dotenv/config';

import { CronJob } from 'cron';
import mongoose from 'mongoose';

import { createApp } from './app.js';
import { clerk, requireUser } from './auth.js';

for (const key of ['MONGODB_URI', 'CLERK_SECRET_KEY', 'CLERK_PUBLISHABLE_KEY']) {
  if (!process.env[key]) {
    console.error(`Missing ${key}`);
    process.exit(1);
  }
}

const app = createApp({ requireUser: [clerk, requireUser] });

await mongoose.connect(process.env.MONGODB_URI, { dbName: process.env.MONGODB_DB || 'mytracker' });
await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));

const port = Number(process.env.PORT) || 5001;
app.listen(port, () => console.log(`MyTracker API on port ${port}`));

// Render's free tier sleeps after 15 idle minutes; ping ourselves every 14 (like Labour-app, D-072).
// Starts whenever API_URL is set (BUG-008: it used to also need NODE_ENV=production).
if (process.env.API_URL) {
  new CronJob('*/14 * * * *', () => {
    fetch(`${process.env.API_URL}/api/health`).catch((e) => console.error('keep-awake ping failed', e.message));
  }).start();
}
