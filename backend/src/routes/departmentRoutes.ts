import { Router } from 'express';
import {
  listDepartments,
  createDepartment,
  updateDepartment,
} from '../controllers/departmentController';
import { authenticate, authorize } from '../middleware/authMiddleware';

const router = Router();

router.get('/', authenticate, listDepartments);
router.post('/', authenticate, authorize('HR Admin'), createDepartment);
router.patch('/:id', authenticate, authorize('HR Admin'), updateDepartment);

export default router;
