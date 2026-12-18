import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import { checkDatabaseConnection } from './config/db';
import { redisClient } from './config/redis';
import authRoutes from './routes/authRoutes';
import userRoutes from './routes/userRoutes';
import auditRoutes from './routes/auditRoutes';
import departmentRoutes from './routes/departmentRoutes';
import jobRoutes from './routes/jobRoutes';
import candidateRoutes from './routes/candidateRoutes';
import applicationRoutes from './routes/applicationRoutes';
import interviewRoutes from './routes/interviewRoutes';
import resumeRoutes from './routes/resumeRoutes';
import matchingRoutes from './routes/matchingRoutes';

dotenv.config();

const app = express();
const PORT = Number(process.env.BACKEND_PORT) || 5000;
const allowedOrigins = (
  process.env.CORS_ORIGIN || 'http://localhost:3000,http://localhost:3001'
)
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

app.get('/api/v1/health', async (_req: Request, res: Response) => {
  try {
    const dbOk = await checkDatabaseConnection();
    const redisOk =
      redisClient.status === 'ready' &&
      (await Promise.race([
        redisClient.ping(),
        new Promise<string>((resolve) => setTimeout(() => resolve(''), 500)),
      ]) === 'PONG');
    res.json({ status: 'ok', database: dbOk, redis: redisOk, timestamp: new Date().toISOString() });
  } catch (err) {
    res.status(503).json({ status: 'error', message: (err as Error).message });
  }
});

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/audit-logs', auditRoutes);
app.use('/api/v1/departments', departmentRoutes);
app.use('/api/v1/jobs', jobRoutes);
app.use('/api/v1/candidates', candidateRoutes);
app.use('/api/v1/applications', applicationRoutes);
app.use('/api/v1/interviews', interviewRoutes);
app.use('/api/v1/resumes', resumeRoutes);
app.use('/api/v1/matching', matchingRoutes);

// Centralized error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ success: false, message: err.message || 'Internal Server Error' });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Hire Sync API running on port ${PORT}`);
  });
}

export default app;