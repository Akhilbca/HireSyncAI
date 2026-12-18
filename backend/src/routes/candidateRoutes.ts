import { Router } from 'express';
import {
  listCandidates,
  getCandidateById,
  createCandidate,
  updateCandidate,
} from '../controllers/candidateController';
import { authenticate, authorize } from '../middleware/authMiddleware';

const router = Router();

router.get('/', authenticate, authorize('HR Admin', 'Recruiter', 'Hiring Manager'), listCandidates);
router.get('/:id', authenticate, authorize('HR Admin', 'Recruiter', 'Hiring Manager'), getCandidateById);
router.post('/', authenticate, authorize('HR Admin', 'Recruiter', 'Employee'), createCandidate);
router.patch('/:id', authenticate, authorize('HR Admin', 'Recruiter'), updateCandidate);

export default router;