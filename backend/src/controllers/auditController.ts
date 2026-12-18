import { Request, Response, NextFunction } from 'express';
import { pool } from '../config/db';

export async function listAuditLogs(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const offset = Math.max(Number(req.query.offset) || 0, 0);
    const action = typeof req.query.action === 'string' ? req.query.action.trim() : '';
    const entityType =
      typeof req.query.entityType === 'string' ? req.query.entityType.trim() : '';

    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (action) {
      conditions.push('a.action = ?');
      params.push(action);
    }

    if (entityType) {
      conditions.push('a.entity_type = ?');
      params.push(entityType);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [rows] = await pool.execute<any[]>(
      `SELECT a.id, a.user_id, u.email AS user_email, u.first_name, u.last_name,
              a.action, a.entity_type, a.entity_id, a.ip_address, a.user_agent,
              a.metadata, a.created_at
       FROM audit_logs a
       LEFT JOIN users u ON a.user_id = u.id
       ${whereClause}
       ORDER BY a.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const [countRows] = await pool.execute<any[]>(
      `SELECT COUNT(*) AS total FROM audit_logs a ${whereClause}`,
      params
    );

    res.json({
      success: true,
      data: {
        items: rows,
        total: Number(countRows[0]?.total || 0),
        limit,
        offset,
      },
    });
  } catch (err) {
    next(err);
  }
}