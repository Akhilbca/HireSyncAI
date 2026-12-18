import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import {
  uploadMiddleware,
  uploadResume,
  getResumeById,
  listResumes,
} from '../controllers/resumeController';
import { authenticate, authorize } from '../middleware/authMiddleware';

const router = Router();

function handleMulterUpload(req: Request, res: Response, next: NextFunction): void {
  uploadMiddleware.single('resume')(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      res.status(400).json({ success: false, message: `Upload error: ${err.message}` });
      return;
    }
    if (err instanceof Error) {
      res.status(400).json({ success: false, message: err.message });
      return;
    }
    next();
  });
}

router.get(
  '/',
  authenticate,
  authorize('HR Admin', 'Recruiter', 'Hiring Manager'),
  listResumes
);
router.get(
  '/:id',
  authenticate,
  authorize('HR Admin', 'Recruiter', 'Hiring Manager'),
  getResumeById
);
router.post(
  '/',
  authenticate,
  authorize('HR Admin', 'Recruiter', 'Employee'),
  handleMulterUpload,
  uploadResume
);

export default router;