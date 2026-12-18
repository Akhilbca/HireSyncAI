import { Router } from 'express';
import { scoreCandidateForJob } from '../controllers/matchingController';
import { authenticate, authorize } from '../middleware/authMiddleware';

const router = Router();

router.post(
  '/score',
  authenticate,
  authorize('HR Admin', 'Recruiter', 'Hiring Manager'),
  scoreCandidateForJob
);

export default router;