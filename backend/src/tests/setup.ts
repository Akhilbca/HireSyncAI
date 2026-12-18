import { redisClient as redis } from '../config/redis';
import { pool } from '../config/db';
import { resumeQueue } from '../queues/resumeQueue';

afterAll(async () => {
  try {
    await resumeQueue.close();
  } catch {
    // ignore if already closed
  }
  try {
    redis.disconnect();
  } catch {
    // ignore if already closed
  }
  try {
    await pool.end();
  } catch {
    // ignore if already closed
  }
});