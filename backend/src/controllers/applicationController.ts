import { Request, Response, NextFunction } from 'express';
import Joi from 'joi';
import { pool } from '../config/db';
import { recordAuditLog } from '../services/auditService';

const createApplicationSchema = Joi.object({
  jobId: Joi.number().integer().positive().required(),
  candidateId: Joi.number().integer().positive().required(),
  matchScore: Joi.number().min(0).max(100).allow(null).optional(),
  note: Joi.string().trim().max(2000).allow('', null).optional(),
});

const updateStageSchema = Joi.object({
  stage: Joi.string()
    .valid('Applied', 'Screening', 'Interview', 'Offer', 'Hired', 'Rejected')
    .required(),
  note: Joi.string().trim().max(2000).allow('', null).optional(),
});

const addNoteSchema = Joi.object({
  content: Joi.string().trim().min(1).max(4000).required(),
});

export async function listApplications(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const offset = Math.max(Number(req.query.offset) || 0, 0);
    const stage = typeof req.query.stage === 'string' ? req.query.stage.trim() : '';
    const jobId = Number(req.query.jobId);
    const candidateId = Number(req.query.candidateId);

    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (stage) {
      conditions.push('a.stage = ?');
      params.push(stage);
    }
    if (Number.isInteger(jobId) && jobId > 0) {
      conditions.push('a.job_id = ?');
      params.push(jobId);
    }
    if (Number.isInteger(candidateId) && candidateId > 0) {
      conditions.push('a.candidate_id = ?');
      params.push(candidateId);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [rows] = await pool.execute<any[]>(
      `SELECT a.id, a.job_id, j.title AS job_title, j.status AS job_status,
              a.candidate_id, c.full_name AS candidate_name, c.email AS candidate_email,
              a.stage, a.match_score, a.applied_at, a.updated_at
       FROM applications a
       JOIN jobs j ON a.job_id = j.id
       JOIN candidates c ON a.candidate_id = c.id
       ${whereClause}
       ORDER BY a.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

export async function getApplicationById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const appId = Number(req.params.id);
    if (!Number.isInteger(appId) || appId <= 0) {
      res.status(400).json({ success: false, message: 'Invalid application ID' });
      return;
    }

    const [appRows] = await pool.execute<any[]>(
      `SELECT a.*, j.title AS job_title, c.full_name AS candidate_name, c.email AS candidate_email
       FROM applications a
       JOIN jobs j ON a.job_id = j.id
       JOIN candidates c ON a.candidate_id = c.id
       WHERE a.id = ?
       LIMIT 1`,
      [appId]
    );

    if (appRows.length === 0) {
      res.status(404).json({ success: false, message: 'Application not found' });
      return;
    }

    const [history] = await pool.execute<any[]>(
      `SELECT h.id, h.from_stage, h.to_stage, h.note, h.changed_at,
              u.first_name AS changed_by_first_name, u.last_name AS changed_by_last_name
       FROM application_history h
       JOIN users u ON h.changed_by = u.id
       WHERE h.application_id = ?
       ORDER BY h.id DESC`,
      [appId]
    );

    const [notes] = await pool.execute<any[]>(
      `SELECT n.id, n.content, n.created_at,
              u.first_name AS author_first_name, u.last_name AS author_last_name
       FROM recruiter_notes n
       JOIN users u ON n.author_id = u.id
       WHERE n.application_id = ?
       ORDER BY n.id DESC`,
      [appId]
    );

    res.json({
      success: true,
      data: {
        ...appRows[0],
        history,
        notes,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function createApplication(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const conn = await pool.getConnection();
  try {
    const { error, value } = createApplicationSchema.validate(req.body, { abortEarly: false });
    if (error) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        details: error.details.map((d) => d.message),
      });
      return;
    }

    const [jobs] = await conn.execute<any[]>('SELECT id, title FROM jobs WHERE id = ? LIMIT 1', [
      value.jobId,
    ]);
    if (jobs.length === 0) {
      res.status(404).json({ success: false, message: 'Job not found' });
      return;
    }

    const [candidates] = await conn.execute<any[]>(
      'SELECT id, full_name FROM candidates WHERE id = ? LIMIT 1',
      [value.candidateId]
    );
    if (candidates.length === 0) {
      res.status(404).json({ success: false, message: 'Candidate not found' });
      return;
    }

    const [dup] = await conn.execute<any[]>(
      'SELECT id FROM applications WHERE job_id = ? AND candidate_id = ? LIMIT 1',
      [value.jobId, value.candidateId]
    );
    if (dup.length > 0) {
      res.status(409).json({
        success: false,
        message: 'Candidate has already applied to this job',
      });
      return;
    }

    await conn.beginTransaction();

    const [result] = await conn.execute<any>(
      `INSERT INTO applications (job_id, candidate_id, stage, match_score)
       VALUES (?, ?, 'Applied', ?)`,
      [value.jobId, value.candidateId, value.matchScore ?? null]
    );

    const applicationId = result.insertId;

    await conn.execute(
      `INSERT INTO application_history (application_id, from_stage, to_stage, changed_by, note)
       VALUES (?, NULL, 'Applied', ?, ?)`,
      [applicationId, req.user!.id, value.note || 'Application submitted']
    );

    await conn.commit();

    await recordAuditLog({
      userId: req.user?.id ?? null,
      action: 'APPLICATION_CREATED',
      entityType: 'application',
      entityId: applicationId,
      metadata: { jobId: value.jobId, candidateId: value.candidateId },
      req,
    });

    res.status(201).json({
      success: true,
      message: 'Application created successfully',
      data: {
        id: applicationId,
        jobId: value.jobId,
        candidateId: value.candidateId,
        stage: 'Applied',
      },
    });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
}

export async function updateApplicationStage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const conn = await pool.getConnection();
  try {
    const appId = Number(req.params.id);
    if (!Number.isInteger(appId) || appId <= 0) {
      res.status(400).json({ success: false, message: 'Invalid application ID' });
      return;
    }

    const { error, value } = updateStageSchema.validate(req.body, { abortEarly: false });
    if (error) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        details: error.details.map((d) => d.message),
      });
      return;
    }

    const [rows] = await conn.execute<any[]>(
      'SELECT id, stage FROM applications WHERE id = ? LIMIT 1',
      [appId]
    );
    if (rows.length === 0) {
      res.status(404).json({ success: false, message: 'Application not found' });
      return;
    }

    const currentStage = rows[0].stage;

    await conn.beginTransaction();

    await conn.execute(
      'UPDATE applications SET stage = ?, updated_at = NOW() WHERE id = ?',
      [value.stage, appId]
    );

    await conn.execute(
      `INSERT INTO application_history (application_id, from_stage, to_stage, changed_by, note)
       VALUES (?, ?, ?, ?, ?)`,
      [appId, currentStage, value.stage, req.user!.id, value.note || null]
    );

    await conn.commit();

    await recordAuditLog({
      userId: req.user?.id ?? null,
      action: 'APPLICATION_STAGE_CHANGED',
      entityType: 'application',
      entityId: appId,
      metadata: { fromStage: currentStage, toStage: value.stage },
      req,
    });

    res.json({
      success: true,
      message: 'Application stage updated',
      data: { id: appId, fromStage: currentStage, toStage: value.stage },
    });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
}

export async function addRecruiterNote(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const appId = Number(req.params.id);
    if (!Number.isInteger(appId) || appId <= 0) {
      res.status(400).json({ success: false, message: 'Invalid application ID' });
      return;
    }

    const { error, value } = addNoteSchema.validate(req.body, { abortEarly: false });
    if (error) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        details: error.details.map((d) => d.message),
      });
      return;
    }

    const [appRows] = await pool.execute<any[]>(
      'SELECT id FROM applications WHERE id = ? LIMIT 1',
      [appId]
    );
    if (appRows.length === 0) {
      res.status(404).json({ success: false, message: 'Application not found' });
      return;
    }

    const [result] = await pool.execute<any>(
      `INSERT INTO recruiter_notes (application_id, author_id, content)
       VALUES (?, ?, ?)`,
      [appId, req.user!.id, value.content]
    );

    await recordAuditLog({
      userId: req.user?.id ?? null,
      action: 'RECRUITER_NOTE_ADDED',
      entityType: 'application',
      entityId: appId,
      metadata: { noteId: result.insertId },
      req,
    });

    res.status(201).json({
      success: true,
      message: 'Note added successfully',
      data: { id: result.insertId, applicationId: appId, content: value.content },
    });
  } catch (err) {
    next(err);
  }
}