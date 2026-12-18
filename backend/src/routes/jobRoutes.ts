import { Router } from 'express';
import {
  listJobs,
  getJobById,
  createJob,
  updateJob,
  deleteJob,
} from '../controllers/jobController';
import { authenticate, authorize } from '../middleware/authMiddleware';

const router = Router();

router.get('/', authenticate, listJobs);
router.get('/:id', authenticate, getJobById);
router.post('/', authenticate, authorize('HR Admin', 'Recruiter'), createJob);
router.patch('/:id', authenticate, authorize('HR Admin', 'Recruiter', 'Hiring Manager'), updateJob);
router.delete('/:id', authenticate, authorize('HR Admin', 'Recruiter'), deleteJob);

export default router;