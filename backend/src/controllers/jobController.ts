import { Request, Response, NextFunction } from 'express';
import Joi from 'joi';
import { pool } from '../config/db';
import { recordAuditLog } from '../services/auditService';

const skillSchema = Joi.object({
  skillName: Joi.string().trim().min(1).max(100).required(),
  isRequired: Joi.boolean().default(true),
  weight: Joi.number().min(0.1).max(10).default(1.0),
});

const createJobSchema = Joi.object({
  title: Joi.string().trim().min(2).max(200).required(),
  departmentId: Joi.number().integer().positive().required(),
  location: Joi.string().trim().min(2).max(150).required(),
  employmentType: Joi.string()
    .valid('Full-time', 'Part-time', 'Contract', 'Internship', 'Remote')
    .required(),
  description: Joi.string().trim().min(10).required(),
  salaryMin: Joi.number().min(0).allow(null).optional(),
  salaryMax: Joi.number().min(Joi.ref('salaryMin')).allow(null).optional(),
  currency: Joi.string().trim().max(10).default('USD'),
  requiredExperienceYears: Joi.number().min(0).max(50).default(0),
  qualifications: Joi.string().trim().allow('', null).optional(),
  vacancies: Joi.number().integer().min(1).default(1),
  status: Joi.string().valid('Draft', 'Open', 'Closed', 'Archived').default('Draft'),
  skills: Joi.array().items(skillSchema).optional(),
});

const updateJobSchema = Joi.object({
  title: Joi.string().trim().min(2).max(200).optional(),
  departmentId: Joi.number().integer().positive().optional(),
  location: Joi.string().trim().min(2).max(150).optional(),
  employmentType: Joi.string()
    .valid('Full-time', 'Part-time', 'Contract', 'Internship', 'Remote')
    .optional(),
  description: Joi.string().trim().min(10).optional(),
  salaryMin: Joi.number().min(0).allow(null).optional(),
  salaryMax: Joi.number().min(0).allow(null).optional(),
  currency: Joi.string().trim().max(10).optional(),
  requiredExperienceYears: Joi.number().min(0).max(50).optional(),
  qualifications: Joi.string().trim().allow('', null).optional(),
  vacancies: Joi.number().integer().min(1).optional(),
  status: Joi.string().valid('Draft', 'Open', 'Closed', 'Archived').optional(),
  skills: Joi.array().items(skillSchema).optional(),
});

export async function listJobs(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const offset = Math.max(Number(req.query.offset) || 0, 0);
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const departmentId = Number(req.query.departmentId);

    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (status) {
      conditions.push('j.status = ?');
      params.push(status);
    }

    if (Number.isInteger(departmentId) && departmentId > 0) {
      conditions.push('j.department_id = ?');
      params.push(departmentId);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [rows] = await pool.execute<any[]>(
      `SELECT j.id, j.title, j.department_id, d.name AS department_name, d.code AS department_code,
              j.created_by, u.first_name AS creator_first_name, u.last_name AS creator_last_name,
              j.location, j.employment_type, j.salary_min, j.salary_max, j.currency,
              j.required_experience_years, j.vacancies, j.status, j.created_at, j.updated_at
       FROM jobs j
       JOIN departments d ON j.department_id = d.id
       JOIN users u ON j.created_by = u.id
       ${whereClause}
       ORDER BY j.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

export async function getJobById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const jobId = Number(req.params.id);
    if (!Number.isInteger(jobId) || jobId <= 0) {
      res.status(400).json({ success: false, message: 'Invalid job ID' });
      return;
    }

    const [jobRows] = await pool.execute<any[]>(
      `SELECT j.*, d.name AS department_name, d.code AS department_code
       FROM jobs j
       JOIN departments d ON j.department_id = d.id
       WHERE j.id = ?
       LIMIT 1`,
      [jobId]
    );

    if (jobRows.length === 0) {
      res.status(404).json({ success: false, message: 'Job not found' });
      return;
    }

    const [skillRows] = await pool.execute<any[]>(
      `SELECT id, job_id, skill_name, is_required, weight
       FROM job_skills
       WHERE job_id = ?
       ORDER BY is_required DESC, weight DESC, skill_name ASC`,
      [jobId]
    );

    res.json({
      success: true,
      data: {
        ...jobRows[0],
        skills: skillRows,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function createJob(req: Request, res: Response, next: NextFunction): Promise<void> {
  const conn = await pool.getConnection();
  try {
    const { error, value } = createJobSchema.validate(req.body, { abortEarly: false });
    if (error) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        details: error.details.map((d) => d.message),
      });
      return;
    }

    const [deptRows] = await conn.execute<any[]>(
      'SELECT id FROM departments WHERE id = ? LIMIT 1',
      [value.departmentId]
    );
    if (deptRows.length === 0) {
      res.status(404).json({ success: false, message: 'Referenced department not found' });
      return;
    }

    await conn.beginTransaction();

    const [result] = await conn.execute<any>(
      `INSERT INTO jobs
        (title, department_id, created_by, location, employment_type, description,
         salary_min, salary_max, currency, required_experience_years, qualifications,
         vacancies, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        value.title,
        value.departmentId,
        req.user!.id,
        value.location,
        value.employmentType,
        value.description,
        value.salaryMin ?? null,
        value.salaryMax ?? null,
        value.currency,
        value.requiredExperienceYears,
        value.qualifications || null,
        value.vacancies,
        value.status,
      ]
    );

    const jobId = result.insertId;

    if (Array.isArray(value.skills) && value.skills.length > 0) {
      for (const s of value.skills) {
        await conn.execute(
          `INSERT INTO job_skills (job_id, skill_name, is_required, weight)
           VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE is_required = VALUES(is_required), weight = VALUES(weight)`,
          [jobId, s.skillName, s.isRequired, s.weight]
        );
      }
    }

    await conn.commit();

    await recordAuditLog({
      userId: req.user?.id ?? null,
      action: 'JOB_CREATED',
      entityType: 'job',
      entityId: jobId,
      metadata: { title: value.title, departmentId: value.departmentId, status: value.status },
      req,
    });

    res.status(201).json({
      success: true,
      message: 'Job created successfully',
      data: { id: jobId, title: value.title, status: value.status },
    });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
}

export async function updateJob(req: Request, res: Response, next: NextFunction): Promise<void> {
  const conn = await pool.getConnection();
  try {
    const jobId = Number(req.params.id);
    if (!Number.isInteger(jobId) || jobId <= 0) {
      res.status(400).json({ success: false, message: 'Invalid job ID' });
      return;
    }

    const { error, value } = updateJobSchema.validate(req.body, { abortEarly: false });
    if (error) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        details: error.details.map((d) => d.message),
      });
      return;
    }

    const [existingRows] = await conn.execute<any[]>(
      'SELECT * FROM jobs WHERE id = ? LIMIT 1',
      [jobId]
    );
    if (existingRows.length === 0) {
      res.status(404).json({ success: false, message: 'Job not found' });
      return;
    }

    const current = existingRows[0];

    await conn.beginTransaction();

    await conn.execute(
      `UPDATE jobs
       SET title = ?, department_id = ?, location = ?, employment_type = ?,
           description = ?, salary_min = ?, salary_max = ?, currency = ?,
           required_experience_years = ?, qualifications = ?, vacancies = ?,
           status = ?, updated_at = NOW()
       WHERE id = ?`,
      [
        value.title ?? current.title,
        value.departmentId ?? current.department_id,
        value.location ?? current.location,
        value.employmentType ?? current.employment_type,
        value.description ?? current.description,
        value.salaryMin !== undefined ? value.salaryMin : current.salary_min,
        value.salaryMax !== undefined ? value.salaryMax : current.salary_max,
        value.currency ?? current.currency,
        value.requiredExperienceYears ?? current.required_experience_years,
        value.qualifications !== undefined ? value.qualifications : current.qualifications,
        value.vacancies ?? current.vacancies,
        value.status ?? current.status,
        jobId,
      ]
    );

    if (Array.isArray(value.skills)) {
      await conn.execute('DELETE FROM job_skills WHERE job_id = ?', [jobId]);
      for (const s of value.skills) {
        await conn.execute(
          `INSERT INTO job_skills (job_id, skill_name, is_required, weight)
           VALUES (?, ?, ?, ?)`,
          [jobId, s.skillName, s.isRequired, s.weight]
        );
      }
    }

    await conn.commit();

    await recordAuditLog({
      userId: req.user?.id ?? null,
      action: 'JOB_UPDATED',
      entityType: 'job',
      entityId: jobId,
      metadata: { status: value.status ?? current.status },
      req,
    });

    res.json({ success: true, message: 'Job updated successfully' });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
}

export async function deleteJob(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const jobId = Number(req.params.id);
    if (!Number.isInteger(jobId) || jobId <= 0) {
      res.status(400).json({ success: false, message: 'Invalid job ID' });
      return;
    }

    const [result] = await pool.execute<any>('DELETE FROM jobs WHERE id = ?', [jobId]);
    if (result.affectedRows === 0) {
      res.status(404).json({ success: false, message: 'Job not found' });
      return;
    }

    await recordAuditLog({
      userId: req.user?.id ?? null,
      action: 'JOB_DELETED',
      entityType: 'job',
      entityId: jobId,
      req,
    });

    res.json({ success: true, message: 'Job deleted successfully' });
  } catch (err) {
    next(err);
  }
}