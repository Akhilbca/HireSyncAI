import { Router } from 'express';
import { listAuditLogs } from '../controllers/auditController';
import { authenticate, authorize } from '../middleware/authMiddleware';

const router = Router();

router.get('/', authenticate, authorize('HR Admin', 'Auditor'), listAuditLogs);

export default router;