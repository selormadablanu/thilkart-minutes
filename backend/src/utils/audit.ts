import { pool } from '../db/pool';

interface AuditParams {
  actorUserId: string | null;
  actorRole?: string;
  action: string;
  entityType: string;
  entityId?: string;
  beforeValue?: unknown;
  afterValue?: unknown;
  reason?: string;
  ipAddress?: string;
}

export async function writeAuditLog(params: AuditParams): Promise<void> {
  await pool.query(
    `INSERT INTO audit_logs
       (actor_user_id, actor_role, action, entity_type, entity_id, before_value, after_value, reason, ip_address)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      params.actorUserId,
      params.actorRole ?? null,
      params.action,
      params.entityType,
      params.entityId ?? null,
      params.beforeValue ? JSON.stringify(params.beforeValue) : null,
      params.afterValue ? JSON.stringify(params.afterValue) : null,
      params.reason ?? null,
      params.ipAddress ?? null,
    ]
  );
}
