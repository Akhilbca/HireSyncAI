import { Router } from 'express';
import { listRoles, listUsers, updateUser } from '../controllers/userController';
import { authenticate, authorize } from '../middleware/authMiddleware';

const router = Router();

router.get('/roles', authenticate, authorize('HR Admin', 'Recruiter'), listRoles);
router.get('/', authenticate, authorize('HR Admin'), listUsers);
router.patch('/:id', authenticate, authorize('HR Admin'), updateUser);

export default router;