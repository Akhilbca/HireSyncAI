import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import Joi from 'joi';
import { pool } from '../config/db';
import { getAccessSecret, getRefreshSecret } from '../middleware/authMiddleware';
import { recordAuditLog } from '../services/auditService';

const registerSchema = Joi.object({
  firstName: Joi.string().trim().min(1).max(100).required(),
  lastName: Joi.string().trim().min(1).max(100).required(),
  email: Joi.string().trim().email({ tlds: { allow: false } }).max(255).required(),
  password: Joi.string().min(8).max(128).required(),
  phone: Joi.string().trim().max(30).allow('', null).optional(),
  departmentId: Joi.number().integer().positive().allow(null).optional(),
  roleName: Joi.string()
    .valid('HR Admin', 'Recruiter', 'Hiring Manager', 'Employee', 'Auditor')
    .optional(),
});

const loginSchema = Joi.object({
  email: Joi.string().trim().email({ tlds: { allow: false } }).required(),
  password: Joi.string().required(),
});

const refreshSchema = Joi.object({
  refreshToken: Joi.string().required(),
});

const forgotPasswordSchema = Joi.object({
  email: Joi.string().trim().email({ tlds: { allow: false } }).required(),
});

const resetPasswordSchema = Joi.object({
  token: Joi.string().required(),
  newPassword: Joi.string().min(8).max(128).required(),
});

function signTokens(userId: number, roleName: string) {
  const accessExpires = (process.env.JWT_ACCESS_EXPIRES || '15m') as jwt.SignOptions['expiresIn'];
  const refreshExpires = (process.env.JWT_REFRESH_EXPIRES || '7d') as jwt.SignOptions['expiresIn'];

  const accessToken = jwt.sign(
    { sub: userId, role: roleName, type: 'access' },
    getAccessSecret(),
    { expiresIn: accessExpires }
  );

  const refreshToken = jwt.sign(
    { sub: userId, role: roleName, type: 'refresh' },
    getRefreshSecret(),
    { expiresIn: refreshExpires }
  );

  return { accessToken, refreshToken };
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { error, value } = registerSchema.validate(req.body, { abortEarly: false });
    if (error) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        details: error.details.map((d) => d.message),
      });
      return;
    }

    const normalizedEmail = value.email.toLowerCase();

    const [existing] = await pool.execute<any[]>(
      'SELECT id FROM users WHERE email = ? LIMIT 1',
      [normalizedEmail]
    );
    if (existing.length > 0) {
      res.status(409).json({ success: false, message: 'An account with this email already exists' });
      return;
    }

    // Public self-registration defaults to Employee unless an authenticated HR Admin assigns a role
    const requestedRole =
      req.user?.roleName === 'HR Admin' && value.roleName ? value.roleName : 'Employee';

    const [roleRows] = await pool.execute<any[]>(
      'SELECT id, name FROM roles WHERE name = ? LIMIT 1',
      [requestedRole]
    );
    if (roleRows.length === 0) {
      res.status(400).json({ success: false, message: 'Configured role not found in database' });
      return;
    }

    const passwordHash = await bcrypt.hash(value.password, 12);

    const [result] = await pool.execute<any>(
      `INSERT INTO users
        (role_id, department_id, first_name, last_name, email, password_hash, phone, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, TRUE)`,
      [
        roleRows[0].id,
        value.departmentId ?? null,
        value.firstName,
        value.lastName,
        normalizedEmail,
        passwordHash,
        value.phone || null,
      ]
    );

    const userId = result.insertId;
    const tokens = signTokens(userId, roleRows[0].name);

    await recordAuditLog({
      userId,
      action: 'USER_REGISTERED',
      entityType: 'user',
      entityId: userId,
      metadata: { email: normalizedEmail, role: roleRows[0].name },
      req,
    });

    res.status(201).json({
      success: true,
      message: 'Registration successful',
      data: {
        user: {
          id: userId,
          firstName: value.firstName,
          lastName: value.lastName,
          email: normalizedEmail,
          role: roleRows[0].name,
          departmentId: value.departmentId ?? null,
        },
        ...tokens,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { error, value } = loginSchema.validate(req.body, { abortEarly: false });
    if (error) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        details: error.details.map((d) => d.message),
      });
      return;
    }

    const normalizedEmail = value.email.toLowerCase();

    const [rows] = await pool.execute<any[]>(
      `SELECT u.id, u.role_id, r.name AS role_name, u.department_id,
              u.first_name, u.last_name, u.email, u.password_hash, u.is_active
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.email = ?
       LIMIT 1`,
      [normalizedEmail]
    );

    const user = rows[0];
    if (!user) {
      res.status(401).json({ success: false, message: 'Invalid email or password' });
      return;
    }

    if (!user.is_active) {
      res.status(403).json({ success: false, message: 'Account is deactivated. Contact HR Admin' });
      return;
    }

    const isMatch = await bcrypt.compare(value.password, user.password_hash);
    if (!isMatch) {
      await recordAuditLog({
        userId: user.id,
        action: 'USER_LOGIN_FAILED',
        entityType: 'user',
        entityId: user.id,
        metadata: { email: normalizedEmail },
        req,
      });
      res.status(401).json({ success: false, message: 'Invalid email or password' });
      return;
    }

    await pool.execute(
      'UPDATE users SET last_login_at = NOW(), updated_at = NOW() WHERE id = ?',
      [user.id]
    );

    const tokens = signTokens(user.id, user.role_name);

    await recordAuditLog({
      userId: user.id,
      action: 'USER_LOGGED_IN',
      entityType: 'user',
      entityId: user.id,
      req,
    });

    res.json({
      success: true,
      message: 'Login successful',
      data: {
        user: {
          id: user.id,
          firstName: user.first_name,
          lastName: user.last_name,
          email: user.email,
          role: user.role_name,
          departmentId: user.department_id,
        },
        ...tokens,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { error, value } = refreshSchema.validate(req.body);
    if (error) {
      res.status(400).json({ success: false, message: 'refreshToken is required' });
      return;
    }

    const decoded = jwt.verify(value.refreshToken, getRefreshSecret()) as unknown as {
      sub: number | string;
      type?: string;
    };
    if (decoded.type && decoded.type !== 'refresh') {
      res.status(401).json({ success: false, message: 'Invalid refresh token type' });
      return;
    }
    const subjectId = Number(decoded.sub);
    if (!Number.isInteger(subjectId) || subjectId <= 0) {
      res.status(401).json({ success: false, message: 'Invalid refresh token subject' });
      return;
    }

    const [rows] = await pool.execute<any[]>(
      `SELECT u.id, r.name AS role_name, u.is_active
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ?
       LIMIT 1`,
      [subjectId]
    );

    const user = rows[0];
    if (!user || !user.is_active) {
      res.status(401).json({ success: false, message: 'User not found or inactive' });
      return;
    }

    const tokens = signTokens(user.id, user.role_name);
    res.json({ success: true, data: tokens });
  } catch {
    res.status(401).json({ success: false, message: 'Invalid or expired refresh token' });
  }
}

export async function me(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Authentication required' });
      return;
    }

    const [rows] = await pool.execute<any[]>(
      `SELECT u.id, u.first_name, u.last_name, u.email, u.phone,
              u.department_id, d.name AS department_name,
              r.name AS role_name, u.last_login_at, u.created_at
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE u.id = ?
       LIMIT 1`,
      [req.user.id]
    );

    if (rows.length === 0) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    const u = rows[0];
    res.json({
      success: true,
      data: {
        id: u.id,
        firstName: u.first_name,
        lastName: u.last_name,
        email: u.email,
        phone: u.phone,
        role: u.role_name,
        departmentId: u.department_id,
        departmentName: u.department_name,
        lastLoginAt: u.last_login_at,
        createdAt: u.created_at,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function forgotPassword(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { error, value } = forgotPasswordSchema.validate(req.body);
    if (error) {
      res.status(400).json({ success: false, message: 'Valid email is required' });
      return;
    }

    const normalizedEmail = value.email.toLowerCase();
    const [rows] = await pool.execute<any[]>(
      'SELECT id, is_active FROM users WHERE email = ? LIMIT 1',
      [normalizedEmail]
    );

    // Return a uniform response to avoid leaking whether an email exists
    const responsePayload: Record<string, unknown> = {
      success: true,
      message: 'If an account with that email exists, a password reset token has been generated.',
    };

    if (rows.length > 0 && rows[0].is_active) {
      const userId = rows[0].id;
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = hashToken(rawToken);

      await pool.execute(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 HOUR))`,
        [userId, tokenHash]
      );

      await recordAuditLog({
        userId,
        action: 'PASSWORD_RESET_REQUESTED',
        entityType: 'user',
        entityId: userId,
        req,
      });

      if (process.env.NODE_ENV !== 'production') {
        responsePayload.devResetToken = rawToken;
      }
    }

    res.json(responsePayload);
  } catch (err) {
    next(err);
  }
}

export async function resetPassword(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const conn = await pool.getConnection();
  try {
    const { error, value } = resetPasswordSchema.validate(req.body, { abortEarly: false });
    if (error) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        details: error.details.map((d) => d.message),
      });
      return;
    }

    const tokenHash = hashToken(value.token);

    await conn.beginTransaction();

    const [tokens] = await conn.execute<any[]>(
      `SELECT id, user_id, expires_at, used_at
       FROM password_reset_tokens
       WHERE token_hash = ?
       LIMIT 1`,
      [tokenHash]
    );

    const resetRecord = tokens[0];
    if (!resetRecord || resetRecord.used_at || new Date(resetRecord.expires_at) <= new Date()) {
      await conn.rollback();
      res.status(400).json({ success: false, message: 'Reset token is invalid or expired' });
      return;
    }

    const passwordHash = await bcrypt.hash(value.newPassword, 12);

    await conn.execute(
      'UPDATE users SET password_hash = ?, updated_at = NOW() WHERE id = ?',
      [passwordHash, resetRecord.user_id]
    );

    await conn.execute(
      'UPDATE password_reset_tokens SET used_at = NOW() WHERE id = ?',
      [resetRecord.id]
    );

    await conn.commit();

    await recordAuditLog({
      userId: resetRecord.user_id,
      action: 'PASSWORD_RESET_COMPLETED',
      entityType: 'user',
      entityId: resetRecord.user_id,
      req,
    });

    res.json({ success: true, message: 'Password has been reset successfully' });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
}