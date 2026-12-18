import { Router } from 'express';
import {
  listInterviews,
  getInterviewById,
  scheduleInterview,
  updateInterview,
  submitInterviewFeedback,
} from '../controllers/interviewController';
import { authenticate, authorize } from '../middleware/authMiddleware';

const router = Router();

router.get(
  '/',
  authenticate,
  authorize('HR Admin', 'Recruiter', 'Hiring Manager'),
  listInterviews
);
router.get(
  '/:id',
  authenticate,
  authorize('HR Admin', 'Recruiter', 'Hiring Manager'),
  getInterviewById
);
router.post(
  '/',
  authenticate,
  authorize('HR Admin', 'Recruiter', 'Hiring Manager'),
  scheduleInterview
);
router.patch(
  '/:id',
  authenticate,
  authorize('HR Admin', 'Recruiter', 'Hiring Manager'),
  updateInterview
);
router.post(
  '/:id/feedback',
  authenticate,
  authorize('HR Admin', 'Recruiter', 'Hiring Manager'),
  submitInterviewFeedback
);

export default router;