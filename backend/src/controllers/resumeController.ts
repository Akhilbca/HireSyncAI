import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { pool } from '../config/db';
import { resumeQueue } from '../queues/resumeQueue';
import { recordAuditLog } from '../services/auditService';

const uploadDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const maxFileSizeMb = Number(process.env.MAX_FILE_SIZE_MB) || 10;

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadDir);
  },
  filename: (_req, file, cb) => {
    const safeExt = path.extname(file.originalname).toLowerCase() || '.bin';
    const uniqueName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${safeExt}`;
    cb(null, uniqueName);
  },
});

export const uploadMiddleware = multer({
  storage,
  limits: {
    fileSize: maxFileSizeMb * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new Error('Unsupported resume format. Allowed: PDF, DOC, DOCX, TXT'));
      return;
    }
    cb(null, true);
  },
});

function computeSha256(filePath: string): string {
  const hash = crypto.createHash('sha256');
  const fileBuffer = fs.readFileSync(filePath);
  hash.update(fileBuffer);
  return hash.digest('hex');
}

export async function uploadResume(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.file) {
      res.status(400).json({ success: false, message: 'Resume file is required (field: resume)' });
      return;
    }

    const candidateIdRaw = req.body?.candidateId;
    let candidateId: number | null = null;
    if (candidateIdRaw !== undefined && candidateIdRaw !== null && String(candidateIdRaw).trim() !== '') {
      const parsedId = Number(candidateIdRaw);
      if (!Number.isInteger(parsedId) || parsedId <= 0) {
        fs.unlinkSync(req.file.path);
        res.status(400).json({ success: false, message: 'Invalid candidateId' });
        return;
      }

      const [candRows] = await pool.execute<any[]>(
        'SELECT id FROM candidates WHERE id = ? LIMIT 1',
        [parsedId]
      );
      if (candRows.length === 0) {
        fs.unlinkSync(req.file.path);
        res.status(404).json({ success: false, message: 'Candidate not found' });
        return;
      }
      candidateId = parsedId;
    }

    const checksum = computeSha256(req.file.path);

    const [duplicateRows] = await pool.execute<any[]>(
      'SELECT id, processing_status, created_at FROM resumes WHERE checksum_sha256 = ? LIMIT 1',
      [checksum]
    );
    if (duplicateRows.length > 0) {
      fs.unlinkSync(req.file.path);
      res.status(409).json({
        success: false,
        message: 'Duplicate resume detected (same file checksum already exists)',
        data: { existingResumeId: duplicateRows[0].id },
      });
      return;
    }

    const [result] = await pool.execute<any>(
      `INSERT INTO resumes
        (candidate_id, original_filename, storage_path, mime_type,
         file_size_bytes, checksum_sha256, processing_status, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, 'Pending', ?)`,
      [
        candidateId,
        req.file.originalname,
        req.file.path,
        req.file.mimetype,
        req.file.size,
        checksum,
        req.user!.id,
      ]
    );

    const resumeId = result.insertId;

    await resumeQueue.add(
      {
        resumeId,
        storagePath: req.file.path,
        mimeType: req.file.mimetype,
        originalFilename: req.file.originalname,
      },
      {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
      }
    );

    await recordAuditLog({
      userId: req.user?.id ?? null,
      action: 'RESUME_UPLOADED',
      entityType: 'resume',
      entityId: resumeId,
      metadata: {
        originalFilename: req.file.originalname,
        candidateId,
        checksumSha256: checksum,
      },
      req,
    });

    res.status(202).json({
      success: true,
      message: 'Resume uploaded and queued for parsing',
      data: {
        id: resumeId,
        candidateId,
        originalFilename: req.file.originalname,
        processingStatus: 'Pending',
      },
    });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    next(err);
  }
}

export async function getResumeById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const resumeId = Number(req.params.id);
    if (!Number.isInteger(resumeId) || resumeId <= 0) {
      res.status(400).json({ success: false, message: 'Invalid resume ID' });
      return;
    }

    const [rows] = await pool.execute<any[]>(
      `SELECT r.id, r.candidate_id, c.full_name AS candidate_name,
              r.original_filename, r.mime_type, r.file_size_bytes,
              r.checksum_sha256, r.processing_status, r.extracted_json,
              r.error_message, r.uploaded_by, r.created_at
       FROM resumes r
       LEFT JOIN candidates c ON r.candidate_id = c.id
       WHERE r.id = ?
       LIMIT 1`,
      [resumeId]
    );

    if (rows.length === 0) {
      res.status(404).json({ success: false, message: 'Resume not found' });
      return;
    }

    res.json({ success: true, data: rows[0] });
  } catch (err) {
    next(err);
  }
}

export async function listResumes(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const offset = Math.max(Number(req.query.offset) || 0, 0);
    const candidateId = Number(req.query.candidateId);

    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (Number.isInteger(candidateId) && candidateId > 0) {
      conditions.push('r.candidate_id = ?');
      params.push(candidateId);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [rows] = await pool.execute<any[]>(
      `SELECT r.id, r.candidate_id, c.full_name AS candidate_name,
              r.original_filename, r.mime_type, r.file_size_bytes,
              r.processing_status, r.created_at
       FROM resumes r
       LEFT JOIN candidates c ON r.candidate_id = c.id
       ${whereClause}
       ORDER BY r.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}