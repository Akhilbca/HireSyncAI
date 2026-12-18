import { Request } from 'express';
import { pool } from '../config/db';

export interface AuditLogInput {
  userId?: number | null;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  metadata?: Record<string, unknown> | null;
  req?: Request;
}

export async function recordAuditLog({
  userId = null,
  action,
  entityType,
  entityId = null,
  metadata = null,
  req,
}: AuditLogInput): Promise<void> {
  const ipAddress =
    (req?.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    req?.socket?.remoteAddress ||
    null;
  const userAgent = req?.headers['user-agent']?.slice(0, 255) || null;

  await pool.execute(
    `INSERT INTO audit_logs
      (user_id, action, entity_type, entity_id, ip_address, user_agent, metadata)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      action,
      entityType,
      entityId !== null ? String(entityId) : null,
      ipAddress,
      userAgent,
      metadata ? JSON.stringify(metadata) : null,
    ]
  );
}