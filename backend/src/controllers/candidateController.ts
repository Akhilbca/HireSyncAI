import { Request, Response, NextFunction } from 'express';
import Joi from 'joi';
import { pool } from '../config/db';
import { recordAuditLog } from '../services/auditService';

const candidateSkillSchema = Joi.object({
  skillName: Joi.string().trim().min(1).max(100).required(),
  proficiency: Joi.string()
    .valid('Beginner', 'Intermediate', 'Advanced', 'Expert')
    .default('Intermediate'),
  yearsExperience: Joi.number().min(0).max(50).default(0),
});

const createCandidateSchema = Joi.object({
  fullName: Joi.string().trim().min(2).max(200).required(),
  email: Joi.string().trim().email().max(255).required(),
  phone: Joi.string().trim().max(30).allow('', null).optional(),
  location: Joi.string().trim().max(150).allow('', null).optional(),
  education: Joi.string().trim().allow('', null).optional(),
  experienceYears: Joi.number().min(0).max(50).default(0),
  previousEmployment: Joi.string().trim().allow('', null).optional(),
  source: Joi.string()
    .valid('Career Portal', 'LinkedIn', 'Referral', 'Agency', 'Job Board', 'Email', 'Direct')
    .default('Direct'),
  skills: Joi.array().items(candidateSkillSchema).optional(),
});

const updateCandidateSchema = Joi.object({
  fullName: Joi.string().trim().min(2).max(200).optional(),
  email: Joi.string().trim().email().max(255).optional(),
  phone: Joi.string().trim().max(30).allow('', null).optional(),
  location: Joi.string().trim().max(150).allow('', null).optional(),
  education: Joi.string().trim().allow('', null).optional(),
  experienceYears: Joi.number().min(0).max(50).optional(),
  previousEmployment: Joi.string().trim().allow('', null).optional(),
  source: Joi.string()
    .valid('Career Portal', 'LinkedIn', 'Referral', 'Agency', 'Job Board', 'Email', 'Direct')
    .optional(),
  skills: Joi.array().items(candidateSkillSchema).optional(),
});

export async function listCandidates(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const offset = Math.max(Number(req.query.offset) || 0, 0);
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const source = typeof req.query.source === 'string' ? req.query.source.trim() : '';

    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (search) {
      conditions.push('(c.full_name LIKE ? OR c.email LIKE ? OR c.location LIKE ?)');
      const likeTerm = `%${search}%`;
      params.push(likeTerm, likeTerm, likeTerm);
    }

    if (source) {
      conditions.push('c.source = ?');
      params.push(source);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [rows] = await pool.execute<any[]>(
      `SELECT c.id, c.full_name, c.email, c.phone, c.location, c.experience_years,
              c.source, c.created_by, c.created_at, c.updated_at
       FROM candidates c
       ${whereClause}
       ORDER BY c.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

export async function getCandidateById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const candidateId = Number(req.params.id);
    if (!Number.isInteger(candidateId) || candidateId <= 0) {
      res.status(400).json({ success: false, message: 'Invalid candidate ID' });
      return;
    }

    const [rows] = await pool.execute<any[]>(
      'SELECT * FROM candidates WHERE id = ? LIMIT 1',
      [candidateId]
    );

    if (rows.length === 0) {
      res.status(404).json({ success: false, message: 'Candidate not found' });
      return;
    }

    const [skills] = await pool.execute<any[]>(
      `SELECT id, candidate_id, skill_name, proficiency, years_experience
       FROM candidate_skills
       WHERE candidate_id = ?
       ORDER BY years_experience DESC, skill_name ASC`,
      [candidateId]
    );

    res.json({
      success: true,
      data: {
        ...rows[0],
        skills,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function createCandidate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const conn = await pool.getConnection();
  try {
    const { error, value } = createCandidateSchema.validate(req.body, { abortEarly: false });
    if (error) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        details: error.details.map((d) => d.message),
      });
      return;
    }

    const normalizedEmail = value.email.toLowerCase();

    const [existing] = await conn.execute<any[]>(
      'SELECT id FROM candidates WHERE email = ? LIMIT 1',
      [normalizedEmail]
    );
    if (existing.length > 0) {
      res.status(409).json({ success: false, message: 'A candidate with this email already exists' });
      return;
    }

    await conn.beginTransaction();

    const [result] = await conn.execute<any>(
      `INSERT INTO candidates
        (full_name, email, phone, location, education, experience_years,
         previous_employment, source, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        value.fullName,
        normalizedEmail,
        value.phone || null,
        value.location || null,
        value.education || null,
        value.experienceYears,
        value.previousEmployment || null,
        value.source,
        req.user?.id ?? null,
      ]
    );

    const candidateId = result.insertId;

    if (Array.isArray(value.skills) && value.skills.length > 0) {
      for (const s of value.skills) {
        await conn.execute(
          `INSERT INTO candidate_skills (candidate_id, skill_name, proficiency, years_experience)
           VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE proficiency = VALUES(proficiency), years_experience = VALUES(years_experience)`,
          [candidateId, s.skillName, s.proficiency, s.yearsExperience]
        );
      }
    }

    await conn.commit();

    await recordAuditLog({
      userId: req.user?.id ?? null,
      action: 'CANDIDATE_CREATED',
      entityType: 'candidate',
      entityId: candidateId,
      metadata: { fullName: value.fullName, email: normalizedEmail, source: value.source },
      req,
    });

    res.status(201).json({
      success: true,
      message: 'Candidate created successfully',
      data: { id: candidateId, fullName: value.fullName, email: normalizedEmail },
    });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
}

export async function updateCandidate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const conn = await pool.getConnection();
  try {
    const candidateId = Number(req.params.id);
    if (!Number.isInteger(candidateId) || candidateId <= 0) {
      res.status(400).json({ success: false, message: 'Invalid candidate ID' });
      return;
    }

    const { error, value } = updateCandidateSchema.validate(req.body, { abortEarly: false });
    if (error) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        details: error.details.map((d) => d.message),
      });
      return;
    }

    const [rows] = await conn.execute<any[]>(
      'SELECT * FROM candidates WHERE id = ? LIMIT 1',
      [candidateId]
    );
    if (rows.length === 0) {
      res.status(404).json({ success: false, message: 'Candidate not found' });
      return;
    }

    const current = rows[0];
    const nextEmail = value.email ? value.email.toLowerCase() : current.email;

    await conn.beginTransaction();

    await conn.execute(
      `UPDATE candidates
       SET full_name = ?, email = ?, phone = ?, location = ?, education = ?,
           experience_years = ?, previous_employment = ?, source = ?, updated_at = NOW()
       WHERE id = ?`,
      [
        value.fullName ?? current.full_name,
        nextEmail,
        value.phone !== undefined ? value.phone || null : current.phone,
        value.location !== undefined ? value.location || null : current.location,
        value.education !== undefined ? value.education || null : current.education,
        value.experienceYears ?? current.experience_years,
        value.previousEmployment !== undefined
          ? value.previousEmployment || null
          : current.previous_employment,
        value.source ?? current.source,
        candidateId,
      ]
    );

    if (Array.isArray(value.skills)) {
      await conn.execute('DELETE FROM candidate_skills WHERE candidate_id = ?', [candidateId]);
      for (const s of value.skills) {
        await conn.execute(
          `INSERT INTO candidate_skills (candidate_id, skill_name, proficiency, years_experience)
           VALUES (?, ?, ?, ?)`,
          [candidateId, s.skillName, s.proficiency, s.yearsExperience]
        );
      }
    }

    await conn.commit();

    await recordAuditLog({
      userId: req.user?.id ?? null,
      action: 'CANDIDATE_UPDATED',
      entityType: 'candidate',
      entityId: candidateId,
      req,
    });

    res.json({ success: true, message: 'Candidate updated successfully' });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
}