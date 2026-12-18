import Redis from 'ioredis';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

export const redisClient = new Redis({
  host: process.env.REDIS_HOST || '127.0.0.1',
  port: Number(process.env.REDIS_PORT) || 6379,
  password: process.env.REDIS_PASSWORD || undefined,
  maxRetriesPerRequest: null,
  retryStrategy(times) {
    return Math.min(times * 500, 5000);
  },
});

let lastErrorTime = 0;
redisClient.on('error', (err: Error) => {
  const now = Date.now();
  if (now - lastErrorTime > 5000) {
    lastErrorTime = now;
    console.warn(`[Redis] Connection warning: ${err.message}`);
  }
});