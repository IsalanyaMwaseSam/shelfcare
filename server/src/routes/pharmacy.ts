import { Router } from 'express';
import { z } from 'zod';
import { db, triggerDebouncedR2Backup } from '../db/connection.js';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { hashSecret, newId, nowIso } from '../utils/security.js';
import { writeAuditLog } from '../utils/audit.js';

export const pharmacyRouter = Router();

pharmacyRouter.use(requireAuth);

pharmacyRouter.get('/staff', requireRole('owner', 'super_admin'), (req: AuthenticatedRequest, res) => {
  const pharmacyId = req.user!.pharmacyId;
  if (!pharmacyId) {
    res.status(400).json({ error: 'No pharmacy associated with this account' });
    return;
  }

  const rows = db
    .prepare(`SELECT id, full_name, email, phone, role, is_active, last_login_at, created_at FROM users WHERE pharmacy_id = ? ORDER BY created_at ASC`)
    .all(pharmacyId) as Array<Record<string, unknown>>;

  res.json({
    staff: rows.map((u) => ({
      id: String(u.id),
      fullName: String(u.full_name),
      email: String(u.email),
      phone: String(u.phone || ''),
      role: String(u.role),
      isActive: Boolean(u.is_active),
      lastLoginAt: u.last_login_at ? String(u.last_login_at) : null,
      createdAt: String(u.created_at),
    })),
  });
});

const createStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().toLowerCase(),
  phone: z.string().trim().max(40).optional().default(''),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  role: z.enum(['staff', 'owner']).default('staff'),
});

pharmacyRouter.post('/staff', requireRole('owner', 'super_admin'), (req: AuthenticatedRequest, res) => {
  const pharmacyId = req.user!.pharmacyId;
  if (!pharmacyId) {
    res.status(400).json({ error: 'No pharmacy associated with this account' });
    return;
  }

  const parsed = createStaffSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid staff details' });
    return;
  }

  const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(parsed.data.email);
  if (existing) {
    res.status(409).json({ error: 'That email address is already registered.' });
    return;
  }

  const id = newId();
  const now = nowIso();
  db.prepare(`
    INSERT INTO users (id, pharmacy_id, full_name, email, phone, password_hash, role, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `).run(id, pharmacyId, parsed.data.fullName, parsed.data.email, parsed.data.phone, hashSecret(parsed.data.password), parsed.data.role, now, now);

  writeAuditLog({
    pharmacyId,
    userId: req.user!.userId,
    userName: req.user!.fullName,
    action: 'staff.added',
    entityType: 'user',
    entityId: id,
    details: `Added ${parsed.data.fullName} (${parsed.data.role})`,
  });

  res.status(201).json({
    staffMember: {
      id,
      fullName: parsed.data.fullName,
      email: parsed.data.email,
      phone: parsed.data.phone,
      role: parsed.data.role,
      isActive: true,
      lastLoginAt: null,
      createdAt: now,
    },
  });
});

pharmacyRouter.patch('/staff/:id/status', requireRole('owner', 'super_admin'), (req: AuthenticatedRequest, res) => {
  const pharmacyId = req.user!.pharmacyId;
  const targetId = String(req.params.id);
  const isActive = Boolean(req.body?.isActive);

  if (targetId === req.user!.userId) {
    res.status(400).json({ error: 'You cannot deactivate your own account.' });
    return;
  }

  const result = db
    .prepare(`UPDATE users SET is_active = ?, updated_at = ? WHERE id = ? AND pharmacy_id = ?`)
    .run(isActive ? 1 : 0, nowIso(), targetId, pharmacyId);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Staff member not found.' });
    return;
  }

  writeAuditLog({
    pharmacyId,
    userId: req.user!.userId,
    userName: req.user!.fullName,
    action: isActive ? 'staff.activated' : 'staff.deactivated',
    entityType: 'user',
    entityId: targetId,
    details: isActive ? 'Reactivated staff account' : 'Deactivated staff account',
  });

  res.json({ ok: true });
});

const resetStaffPasswordSchema = z.object({
  newPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

pharmacyRouter.post('/staff/:id/reset-password', requireRole('owner', 'super_admin'), (req: AuthenticatedRequest, res) => {
  const pharmacyId = req.user!.pharmacyId;
  const targetId = String(req.params.id);
  const parsed = resetStaffPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password' });
    return;
  }

  const result = db
    .prepare(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ? AND pharmacy_id = ?`)
    .run(hashSecret(parsed.data.newPassword), nowIso(), targetId, pharmacyId);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Staff member not found.' });
    return;
  }

  writeAuditLog({
    pharmacyId,
    userId: req.user!.userId,
    userName: req.user!.fullName,
    action: 'staff.password_reset',
    entityType: 'user',
    entityId: targetId,
    details: 'Owner reset staff member password',
  });

  triggerDebouncedR2Backup();
  res.json({ ok: true });
});
