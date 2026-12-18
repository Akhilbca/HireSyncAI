import { Request, Response, NextFunction } from 'express';
import Joi from 'joi';
import { pool } from '../config/db';
import { recordAuditLog } from '../services/auditService';

const scheduleInterviewSchema = Joi.object({
  applicationId: Joi.number().integer().positive().required(),
  interviewerId: Joi.number().integer().positive().required(),
  scheduledAt: Joi.date().iso().required(),
  durationMinutes: Joi.number().integer().min(10).max(480).default(45),
  interviewType: Joi.string()
    .valid('Phone', 'Video', 'In-Person', 'Technical', 'HR')
    .default('Video'),
  meetingLink: Joi.string().trim().max(500).allow('', null).optional(),
});

const updateInterviewSchema = Joi.object({
  scheduledAt: Joi.date().iso().optional(),
  durationMinutes: Joi.number().integer().min(10).max(480).optional(),
  interviewType: Joi.string()
    .valid('Phone', 'Video', 'In-Person', 'Technical', 'HR')
    .optional(),
  meetingLink: Joi.string().trim().max(500).allow('', null).optional(),
  status: Joi.string()
    .valid('Scheduled', 'Completed', 'Cancelled', 'Rescheduled')
    .optional(),
});

const submitFeedbackSchema = Joi.object({
  rating: Joi.number().integer().min(1).max(5).required(),
  recommendation: Joi.string()
    .valid('Strong Hire', 'Hire', 'Hold', 'No Hire')
    .required(),
  comments: Joi.string().trim().max(4000).allow('', null).optional(),
});

export async function listInterviews(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const offset = Math.max(Number(req.query.offset) || 0, 0);
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const applicationId = Number(req.query.applicationId);

    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (status) {
      conditions.push('i.status = ?');
      params.push(status);
    }
    if (Number.isInteger(applicationId) && applicationId > 0) {
      conditions.push('i.application_id = ?');
      params.push(applicationId);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [rows] = await pool.execute<any[]>(
      `SELECT i.id, i.application_id, i.interviewer_id,
              iu.first_name AS interviewer_first_name, iu.last_name AS interviewer_last_name,
              i.scheduled_at, i.duration_minutes, i.interview_type, i.meeting_link,
              i.status, i.created_at, i.updated_at,
              a.job_id, j.title AS job_title,
              a.candidate_id, c.full_name AS candidate_name
       FROM interviews i
       JOIN users iu ON i.interviewer_id = iu.id
       JOIN applications a ON i.application_id = a.id
       JOIN jobs j ON a.job_id = j.id
       JOIN candidates c ON a.candidate_id = c.id
       ${whereClause}
       ORDER BY i.scheduled_at DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

export async function getInterviewById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const interviewId = Number(req.params.id);
    if (!Number.isInteger(interviewId) || interviewId <= 0) {
      res.status(400).json({ success: false, message: 'Invalid interview ID' });
      return;
    }

    const [rows] = await pool.execute<any[]>(
      `SELECT i.*,
              iu.first_name AS interviewer_first_name, iu.last_name AS interviewer_last_name,
              j.title AS job_title, c.full_name AS candidate_name, c.email AS candidate_email
       FROM interviews i
       JOIN users iu ON i.interviewer_id = iu.id
       JOIN applications a ON i.application_id = a.id
       JOIN jobs j ON a.job_id = j.id
       JOIN candidates c ON a.candidate_id = c.id
       WHERE i.id = ?
       LIMIT 1`,
      [interviewId]
    );

    if (rows.length === 0) {
      res.status(404).json({ success: false, message: 'Interview not found' });
      return;
    }

    const [feedback] = await pool.execute<any[]>(
      `SELECT f.id, f.interview_id, f.submitted_by,
              u.first_name AS reviewer_first_name, u.last_name AS reviewer_last_name,
              f.rating, f.recommendation, f.comments, f.created_at
       FROM interview_feedback f
       JOIN users u ON f.submitted_by = u.id
       WHERE f.interview_id = ?
       ORDER BY f.id DESC`,
      [interviewId]
    );

    res.json({
      success: true,
      data: {
        ...rows[0],
        feedback,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function scheduleInterview(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { error, value } = scheduleInterviewSchema.validate(req.body, { abortEarly: false });
    if (error) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        details: error.details.map((d) => d.message),
      });
      return;
    }

    const [apps] = await pool.execute<any[]>(
      'SELECT id FROM applications WHERE id = ? LIMIT 1',
      [value.applicationId]
    );
    if (apps.length === 0) {
      res.status(404).json({ success: false, message: 'Application not found' });
      return;
    }

    const [interviewers] = await pool.execute<any[]>(
      'SELECT id FROM users WHERE id = ? AND is_active = TRUE LIMIT 1',
      [value.interviewerId]
    );
    if (interviewers.length === 0) {
      res.status(404).json({ success: false, message: 'Active interviewer not found' });
      return;
    }

    const mysqlDatetime = new Date(value.scheduledAt)
      .toISOString()
      .slice(0, 19)
      .replace('T', ' ');

    const [result] = await pool.execute<any>(
      `INSERT INTO interviews
        (application_id, interviewer_id, scheduled_at, duration_minutes,
         interview_type, meeting_link, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, 'Scheduled', ?)`,
      [
        value.applicationId,
        value.interviewerId,
        mysqlDatetime,
        value.durationMinutes,
        value.interviewType,
        value.meetingLink || null,
        req.user!.id,
      ]
    );

    const interviewId = result.insertId;

    await recordAuditLog({
      userId: req.user?.id ?? null,
      action: 'INTERVIEW_SCHEDULED',
      entityType: 'interview',
      entityId: interviewId,
      metadata: {
        applicationId: value.applicationId,
        interviewerId: value.interviewerId,
        scheduledAt: mysqlDatetime,
      },
      req,
    });

    res.status(201).json({
      success: true,
      message: 'Interview scheduled successfully',
      data: {
        id: interviewId,
        applicationId: value.applicationId,
        interviewerId: value.interviewerId,
        scheduledAt: mysqlDatetime,
        status: 'Scheduled',
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateInterview(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const interviewId = Number(req.params.id);
    if (!Number.isInteger(interviewId) || interviewId <= 0) {
      res.status(400).json({ success: false, message: 'Invalid interview ID' });
      return;
    }

    const { error, value } = updateInterviewSchema.validate(req.body, { abortEarly: false });
    if (error) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        details: error.details.map((d) => d.message),
      });
      return;
    }

    const [rows] = await pool.execute<any[]>(
      'SELECT * FROM interviews WHERE id = ? LIMIT 1',
      [interviewId]
    );
    if (rows.length === 0) {
      res.status(404).json({ success: false, message: 'Interview not found' });
      return;
    }

    const current = rows[0];
    const nextScheduledAt = value.scheduledAt
      ? new Date(value.scheduledAt).toISOString().slice(0, 19).replace('T', ' ')
      : current.scheduled_at;

    await pool.execute(
      `UPDATE interviews
       SET scheduled_at = ?, duration_minutes = ?, interview_type = ?,
           meeting_link = ?, status = ?, updated_at = NOW()
       WHERE id = ?`,
      [
        nextScheduledAt,
        value.durationMinutes ?? current.duration_minutes,
        value.interviewType ?? current.interview_type,
        value.meetingLink !== undefined ? value.meetingLink || null : current.meeting_link,
        value.status ?? current.status,
        interviewId,
      ]
    );

    await recordAuditLog({
      userId: req.user?.id ?? null,
      action: 'INTERVIEW_UPDATED',
      entityType: 'interview',
      entityId: interviewId,
      metadata: { status: value.status ?? current.status },
      req,
    });

    res.json({ success: true, message: 'Interview updated successfully' });
  } catch (err) {
    next(err);
  }
}

export async function submitInterviewFeedback(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const interviewId = Number(req.params.id);
    if (!Number.isInteger(interviewId) || interviewId <= 0) {
      res.status(400).json({ success: false, message: 'Invalid interview ID' });
      return;
    }

    const { error, value } = submitFeedbackSchema.validate(req.body, { abortEarly: false });
    if (error) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        details: error.details.map((d) => d.message),
      });
      return;
    }

    const [interviews] = await pool.execute<any[]>(
      'SELECT id FROM interviews WHERE id = ? LIMIT 1',
      [interviewId]
    );
    if (interviews.length === 0) {
      res.status(404).json({ success: false, message: 'Interview not found' });
      return;
    }

    const [result] = await pool.execute<any>(
      `INSERT INTO interview_feedback (interview_id, submitted_by, rating, recommendation, comments)
       VALUES (?, ?, ?, ?, ?)`,
      [interviewId, req.user!.id, value.rating, value.recommendation, value.comments || null]
    );

    await recordAuditLog({
      userId: req.user?.id ?? null,
      action: 'INTERVIEW_FEEDBACK_SUBMITTED',
      entityType: 'interview',
      entityId: interviewId,
      metadata: {
        feedbackId: result.insertId,
        rating: value.rating,
        recommendation: value.recommendation,
      },
      req,
    });

    res.status(201).json({
      success: true,
      message: 'Feedback submitted successfully',
      data: {
        id: result.insertId,
        interviewId,
        rating: value.rating,
        recommendation: value.recommendation,
      },
    });
  } catch (err) {
    next(err);
  }
}