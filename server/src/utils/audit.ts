import { db } from '../db/connection.js';
import { newId, nowIso } from './security.js';

export function writeAuditLog(params: {
  pharmacyId?: string | null;
  userId?: string | null;
  userName?: string;
  action: string;
  entityType: string;
  entityId?: string;
  details?: string;
}): void {
  try {
    const stmt = db.prepare(`
      INSERT INTO audit_logs (id, pharmacy_id, user_id, user_name, action, entity_type, entity_id, details, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      newId(),
      params.pharmacyId ?? null,
      params.userId ?? null,
      params.userName ?? '',
      params.action,
      params.entityType,
      params.entityId ?? '',
      params.details ?? '',
      nowIso()
    );
  } catch {
    // Non-blocking audit logging
  }
}
