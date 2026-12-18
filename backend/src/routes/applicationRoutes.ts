import { Router } from 'express';
import {
  listApplications,
  getApplicationById,
  createApplication,
  updateApplicationStage,
  addRecruiterNote,
} from '../controllers/applicationController';
import { authenticate, authorize } from '../middleware/authMiddleware';

const router = Router();

router.get(
  '/',
  authenticate,
  authorize('HR Admin', 'Recruiter', 'Hiring Manager'),
  listApplications
);
router.get(
  '/:id',
  authenticate,
  authorize('HR Admin', 'Recruiter', 'Hiring Manager'),
  getApplicationById
);
router.post(
  '/',
  authenticate,
  authorize('HR Admin', 'Recruiter', 'Employee'),
  createApplication
);
router.patch(
  '/:id/stage',
  authenticate,
  authorize('HR Admin', 'Recruiter', 'Hiring Manager'),
  updateApplicationStage
);
router.post(
  '/:id/notes',
  authenticate,
  authorize('HR Admin', 'Recruiter', 'Hiring Manager'),
  addRecruiterNote
);

export default router;