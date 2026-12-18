import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db';

export type RoleName = 'HR Admin' | 'Recruiter' | 'Hiring Manager' | 'Employee' | 'Auditor';

export interface AuthUser {
  id: number;
  roleId: number;
  roleName: RoleName;
  departmentId: number | null;
  email: string;
  firstName: string;
  lastName: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function getAccessSecret(): string {
  return process.env.JWT_ACCESS_SECRET || 'dev_access_secret_change_in_prod';
}

export function getRefreshSecret(): string {
  return process.env.JWT_REFRESH_SECRET || 'dev_refresh_secret_change_in_prod';
}

export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ success: false, message: 'Missing or invalid authorization token' });
    return;
  }

  const token = authHeader.slice(7).trim();

  try {
    const decoded = jwt.verify(token, getAccessSecret()) as unknown as { sub: number | string; type?: string };
    if (decoded.type && decoded.type !== 'access') {
      res.status(401).json({ success: false, message: 'Invalid token type' });
      return;
    }
    const subjectId = Number(decoded.sub);
    if (!Number.isInteger(subjectId) || subjectId <= 0) {
      res.status(401).json({ success: false, message: 'Invalid token subject' });
      return;
    }

    const [rows] = await pool.execute<any[]>(
      `SELECT u.id, u.role_id, r.name AS role_name, u.department_id,
              u.email, u.first_name, u.last_name, u.is_active
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ?
       LIMIT 1`,
      [subjectId]
    );

    const user = rows[0];
    if (!user || !user.is_active) {
      res.status(401).json({ success: false, message: 'Account is inactive or not found' });
      return;
    }

    req.user = {
      id: user.id,
      roleId: user.role_id,
      roleName: user.role_name,
      departmentId: user.department_id,
      email: user.email,
      firstName: user.first_name,
      lastName: user.last_name,
    };

    next();
  } catch {
    res.status(401).json({ success: false, message: 'Token expired or invalid' });
  }
}

export function authorize(...allowedRoles: RoleName[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Authentication required' });
      return;
    }

    if (!allowedRoles.includes(req.user.roleName)) {
      res.status(403).json({
        success: false,
        message: 'Forbidden: insufficient permissions for this action',
      });
      return;
    }

    next();
  };
}