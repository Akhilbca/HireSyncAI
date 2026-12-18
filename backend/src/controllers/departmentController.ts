import { Request, Response, NextFunction } from 'express';
import Joi from 'joi';
import { pool } from '../config/db';
import { recordAuditLog } from '../services/auditService';

const createDepartmentSchema = Joi.object({
  name: Joi.string().trim().min(2).max(100).required(),
  code: Joi.string().trim().min(2).max(20).uppercase().required(),
  headUserId: Joi.number().integer().positive().allow(null).optional(),
});

const updateDepartmentSchema = Joi.object({
  name: Joi.string().trim().min(2).max(100).optional(),
  code: Joi.string().trim().min(2).max(20).uppercase().optional(),
  headUserId: Joi.number().integer().positive().allow(null).optional(),
});

export async function listDepartments(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const [rows] = await pool.execute<any[]>(
      `SELECT d.id, d.name, d.code, d.head_user_id, d.created_at, d.updated_at,
              u.first_name AS head_first_name, u.last_name AS head_last_name, u.email AS head_email
       FROM departments d
       LEFT JOIN users u ON d.head_user_id = u.id
       ORDER BY d.name ASC`
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

export async function createDepartment(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { error, value } = createDepartmentSchema.validate(req.body, { abortEarly: false });
    if (error) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        details: error.details.map((d) => d.message),
      });
      return;
    }

    const [existing] = await pool.execute<any[]>(
      'SELECT id FROM departments WHERE name = ? OR code = ? LIMIT 1',
      [value.name, value.code]
    );
    if (existing.length > 0) {
      res.status(409).json({ success: false, message: 'Department name or code already exists' });
      return;
    }

    const [result] = await pool.execute<any>(
      `INSERT INTO departments (name, code, head_user_id)
       VALUES (?, ?, ?)`,
      [value.name, value.code, value.headUserId ?? null]
    );

    const deptId = result.insertId;

    await recordAuditLog({
      userId: req.user?.id ?? null,
      action: 'DEPARTMENT_CREATED',
      entityType: 'department',
      entityId: deptId,
      metadata: { name: value.name, code: value.code },
      req,
    });

    res.status(201).json({
      success: true,
      message: 'Department created successfully',
      data: {
        id: deptId,
        name: value.name,
        code: value.code,
        headUserId: value.headUserId ?? null,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateDepartment(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const deptId = Number(req.params.id);
    if (!Number.isInteger(deptId) || deptId <= 0) {
      res.status(400).json({ success: false, message: 'Invalid department ID' });
      return;
    }

    const { error, value } = updateDepartmentSchema.validate(req.body, { abortEarly: false });
    if (error) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        details: error.details.map((d) => d.message),
      });
      return;
    }

    const [rows] = await pool.execute<any[]>(
      'SELECT id, name, code, head_user_id FROM departments WHERE id = ? LIMIT 1',
      [deptId]
    );
    if (rows.length === 0) {
      res.status(404).json({ success: false, message: 'Department not found' });
      return;
    }

    const current = rows[0];
    const nextName = value.name ?? current.name;
    const nextCode = value.code ?? current.code;
    const nextHeadUserId = value.headUserId !== undefined ? value.headUserId : current.head_user_id;

    await pool.execute(
      `UPDATE departments
       SET name = ?, code = ?, head_user_id = ?, updated_at = NOW()
       WHERE id = ?`,
      [nextName, nextCode, nextHeadUserId, deptId]
    );

    await recordAuditLog({
      userId: req.user?.id ?? null,
      action: 'DEPARTMENT_UPDATED',
      entityType: 'department',
      entityId: deptId,
      metadata: { name: nextName, code: nextCode, headUserId: nextHeadUserId },
      req,
    });

    res.json({ success: true, message: 'Department updated successfully' });
  } catch (err) {
    next(err);
  }
}
