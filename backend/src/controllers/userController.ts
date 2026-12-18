import { Request, Response, NextFunction } from 'express';
import Joi from 'joi';
import { pool } from '../config/db';
import { recordAuditLog } from '../services/auditService';

const updateUserSchema = Joi.object({
  roleName: Joi.string()
    .valid('HR Admin', 'Recruiter', 'Hiring Manager', 'Employee', 'Auditor')
    .optional(),
  departmentId: Joi.number().integer().positive().allow(null).optional(),
  isActive: Joi.boolean().optional(),
  phone: Joi.string().trim().max(30).allow('', null).optional(),
});

export async function listRoles(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const [rows] = await pool.execute<any[]>(
      'SELECT id, name, description, created_at FROM roles ORDER BY id ASC'
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

export async function listUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const offset = Math.max(Number(req.query.offset) || 0, 0);

    const [rows] = await pool.execute<any[]>(
      `SELECT u.id, u.first_name, u.last_name, u.email, u.phone,
              u.is_active, u.last_login_at, u.created_at, u.updated_at,
              r.id AS role_id, r.name AS role_name,
              d.id AS department_id, d.name AS department_name
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN departments d ON u.department_id = d.id
       ORDER BY u.id DESC
       LIMIT ? OFFSET ?`,
      [limit, offset]
    );

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
}

export async function updateUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const targetUserId = Number(req.params.id);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      res.status(400).json({ success: false, message: 'Invalid user ID' });
      return;
    }

    const { error, value } = updateUserSchema.validate(req.body, { abortEarly: false });
    if (error) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        details: error.details.map((d) => d.message),
      });
      return;
    }

    const [existingRows] = await pool.execute<any[]>(
      'SELECT id, role_id, department_id, is_active, phone FROM users WHERE id = ? LIMIT 1',
      [targetUserId]
    );
    if (existingRows.length === 0) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    const current = existingRows[0];
    let nextRoleId = current.role_id;

    if (value.roleName) {
      const [roleRows] = await pool.execute<any[]>(
        'SELECT id FROM roles WHERE name = ? LIMIT 1',
        [value.roleName]
      );
      if (roleRows.length === 0) {
        res.status(400).json({ success: false, message: 'Invalid role name' });
        return;
      }
      nextRoleId = roleRows[0].id;
    }

    const nextDepartmentId =
      value.departmentId !== undefined ? value.departmentId : current.department_id;
    const nextIsActive = value.isActive !== undefined ? value.isActive : current.is_active;
    const nextPhone = value.phone !== undefined ? value.phone || null : current.phone;

    await pool.execute(
      `UPDATE users
       SET role_id = ?, department_id = ?, is_active = ?, phone = ?, updated_at = NOW()
       WHERE id = ?`,
      [nextRoleId, nextDepartmentId, nextIsActive, nextPhone, targetUserId]
    );

    await recordAuditLog({
      userId: req.user?.id ?? null,
      action: 'USER_UPDATED_BY_ADMIN',
      entityType: 'user',
      entityId: targetUserId,
      metadata: {
        roleName: value.roleName,
        departmentId: nextDepartmentId,
        isActive: nextIsActive,
      },
      req,
    });

    res.json({ success: true, message: 'User updated successfully' });
  } catch (err) {
    next(err);
  }
}