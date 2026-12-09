import { Router } from 'express';
import { z } from 'zod';
import { db, runImmediateR2Backup, triggerDebouncedR2Backup } from '../db/connection.js';
import { config } from '../config.js';
import { insertStarterCatalogForPharmacy } from '../db/seed.js';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { hashSecret, newId, nowIso } from '../utils/security.js';
import { writeAuditLog } from '../utils/audit.js';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole('super_admin'));

adminRouter.get('/overview', (_req, res) => {
  const totalPharmacies = Number((db.prepare(`SELECT COUNT(*) as c FROM pharmacies`).get() as { c: number }).c);
  const activePharmacies = Number((db.prepare(`SELECT COUNT(*) as c FROM pharmacies WHERE status = 'active'`).get() as { c: number }).c);
  const totalUsers = Number((db.prepare(`SELECT COUNT(*) as c FROM users WHERE role != 'super_admin'`).get() as { c: number }).c);
  const totalSalesCount = Number((db.prepare(`SELECT COUNT(*) as c FROM sales WHERE deleted_at IS NULL`).get() as { c: number }).c);
  const totalProductsCount = Number((db.prepare(`SELECT COUNT(*) as c FROM products WHERE deleted_at IS NULL`).get() as { c: number }).c);
  const totalSyncs = Number((db.prepare(`SELECT COUNT(*) as c FROM sync_logs`).get() as { c: number }).c);

  const pharmacies = db
    .prepare(`
      SELECT
        p.id, p.name, p.phone, p.email, p.address, p.license_number, p.currency, p.accent_color, p.status, p.created_at, p.updated_at,
        (SELECT COUNT(*) FROM users u WHERE u.pharmacy_id = p.id) as user_count,
        (SELECT COUNT(*) FROM products pr WHERE pr.pharmacy_id = p.id AND pr.deleted_at IS NULL) as product_count,
        (SELECT COUNT(*) FROM sales s WHERE s.pharmacy_id = p.id AND s.deleted_at IS NULL) as sales_count,
        (SELECT COALESCE(SUM(s.total), 0) FROM sales s WHERE s.pharmacy_id = p.id AND s.deleted_at IS NULL) as sales_volume,
        (SELECT MAX(sl.synced_at) FROM sync_logs sl WHERE sl.pharmacy_id = p.id) as last_synced_at
      FROM pharmacies p
      ORDER BY p.created_at DESC
    `)
    .all() as Array<Record<string, unknown>>;

  const users = db
    .prepare(`
      SELECT
        u.id, u.full_name, u.email, u.phone, u.role, u.is_active, u.last_login_at, u.created_at,
        u.pharmacy_id, p.name as pharmacy_name
      FROM users u
      LEFT JOIN pharmacies p ON p.id = u.pharmacy_id
      ORDER BY u.created_at DESC
    `)
    .all() as Array<Record<string, unknown>>;

  const syncLogs = db
    .prepare(`
      SELECT sl.*, p.name as pharmacy_name
      FROM sync_logs sl
      LEFT JOIN pharmacies p ON p.id = sl.pharmacy_id
      ORDER BY sl.synced_at DESC
      LIMIT 60
    `)
    .all() as Array<Record<string, unknown>>;

  const auditLogs = db
    .prepare(`
      SELECT al.*, p.name as pharmacy_name
      FROM audit_logs al
      LEFT JOIN pharmacies p ON p.id = al.pharmacy_id
      ORDER BY al.created_at DESC
      LIMIT 80
    `)
    .all() as Array<Record<string, unknown>>;

  res.json({
    metrics: {
      totalPharmacies,
      activePharmacies,
      totalUsers,
      totalSalesCount,
      totalProductsCount,
      totalSyncs,
    },
    pharmacies: pharmacies.map((p) => ({
      id: String(p.id),
      name: String(p.name),
      phone: String(p.phone || ''),
      email: String(p.email || ''),
      address: String(p.address || ''),
      licenseNumber: String(p.license_number || ''),
      currency: String(p.currency || 'KES'),
      accentColor: String(p.accent_color || '#0F6E5D'),
      status: String(p.status),
      userCount: Number(p.user_count || 0),
      productCount: Number(p.product_count || 0),
      salesCount: Number(p.sales_count || 0),
      salesVolume: Number(p.sales_volume || 0),
      lastSyncedAt: p.last_synced_at ? String(p.last_synced_at) : null,
      createdAt: String(p.created_at),
    })),
    users: users.map((u) => ({
      id: String(u.id),
      fullName: String(u.full_name),
      email: String(u.email),
      phone: String(u.phone || ''),
      role: String(u.role),
      isActive: Boolean(u.is_active),
      pharmacyId: u.pharmacy_id ? String(u.pharmacy_id) : null,
      pharmacyName: u.pharmacy_name ? String(u.pharmacy_name) : 'Platform',
      lastLoginAt: u.last_login_at ? String(u.last_login_at) : null,
      createdAt: String(u.created_at),
    })),
    syncLogs: syncLogs.map((l) => ({
      id: String(l.id),
      pharmacyId: String(l.pharmacy_id),
      pharmacyName: String(l.pharmacy_name || 'Unknown'),
      userName: String(l.user_name || ''),
      deviceId: String(l.device_id || ''),
      pushedCount: Number(l.pushed_count || 0),
      pulledCount: Number(l.pulled_count || 0),
      status: String(l.status || 'success'),
      syncedAt: String(l.synced_at),
    })),
    auditLogs: auditLogs.map((a) => ({
      id: String(a.id),
      pharmacyName: a.pharmacy_name ? String(a.pharmacy_name) : 'Platform',
      userName: String(a.user_name || ''),
      action: String(a.action),
      entityType: String(a.entity_type),
      details: String(a.details || ''),
      createdAt: String(a.created_at),
    })),
  });
});

const createPharmacySchema = z.object({
  pharmacyName: z.string().trim().min(2).max(120),
  ownerName: z.string().trim().min(2).max(100),
  ownerEmail: z.string().trim().email().toLowerCase(),
  ownerPhone: z.string().trim().max(40).optional().default(''),
  ownerPassword: z.string().min(8).max(128),
  currency: z.string().trim().min(3).max(6).default('UGX'),
  address: z.string().trim().max(200).optional().default(''),
  licenseNumber: z.string().trim().max(80).optional().default(''),
});

adminRouter.post('/pharmacies', (req: AuthenticatedRequest, res) => {
  const parsed = createPharmacySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid pharmacy details' });
    return;
  }

  const d = parsed.data;
  const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(d.ownerEmail);
  if (existing) {
    res.status(409).json({ error: 'An account with this owner email already exists.' });
    return;
  }

  const now = nowIso();
  const pharmacyId = newId();
  const userId = newId();

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO pharmacies (
        id, name, tagline, phone, email, address, license_number,
        currency, tax_rate, receipt_footer, accent_color, logo_data,
        payment_methods, status, created_at, updated_at
      ) VALUES (?, ?, '', ?, ?, ?, ?, ?, 0, ?, '#0F6E5D', '', '["Cash","MTN MoMo","Airtel Money","Card"]', 'active', ?, ?)
    `).run(
      pharmacyId, d.pharmacyName, d.ownerPhone, d.ownerEmail, d.address,
      d.licenseNumber, d.currency, `Thank you for visiting ${d.pharmacyName}.`, now, now
    );

    db.prepare(`
      INSERT INTO users (id, pharmacy_id, full_name, email, phone, password_hash, role, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'owner', 1, ?, ?)
    `).run(userId, pharmacyId, d.ownerName, d.ownerEmail, d.ownerPhone, hashSecret(d.ownerPassword), now, now);

    insertStarterCatalogForPharmacy(pharmacyId, now);
    db.exec('COMMIT');
    triggerDebouncedR2Backup();
  } catch {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Could not create pharmacy.' });
    return;
  }

  writeAuditLog({
    pharmacyId,
    userId: req.user!.userId,
    userName: req.user!.fullName,
    action: 'admin.pharmacy_created',
    entityType: 'pharmacy',
    entityId: pharmacyId,
    details: `Onboarded "${d.pharmacyName}" for ${d.ownerEmail}`,
  });

  res.status(201).json({ ok: true, pharmacyId, userId });
});

adminRouter.patch('/pharmacies/:id/status', (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const status = req.body?.status === 'suspended' ? 'suspended' : 'active';
  const result = db.prepare(`UPDATE pharmacies SET status = ?, updated_at = ? WHERE id = ?`).run(status, nowIso(), id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Pharmacy not found.' });
    return;
  }

  writeAuditLog({
    pharmacyId: id,
    userId: req.user!.userId,
    userName: req.user!.fullName,
    action: `admin.pharmacy_${status}`,
    entityType: 'pharmacy',
    entityId: id,
    details: `Changed pharmacy status to ${status}`,
  });

  res.json({ ok: true, status });
});

adminRouter.patch('/users/:id/status', (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const isActive = Boolean(req.body?.isActive);
  if (id === req.user!.userId) {
    res.status(400).json({ error: 'You cannot deactivate your own admin account.' });
    return;
  }

  const result = db.prepare(`UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?`).run(isActive ? 1 : 0, nowIso(), id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  writeAuditLog({
    userId: req.user!.userId,
    userName: req.user!.fullName,
    action: isActive ? 'admin.user_activated' : 'admin.user_deactivated',
    entityType: 'user',
    entityId: id,
    details: isActive ? 'Activated user account' : 'Deactivated user account',
  });

  res.json({ ok: true });
});

const resetPasswordSchema = z.object({
  newPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

adminRouter.post('/users/:id/reset-password', (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password' });
    return;
  }

  const result = db
    .prepare(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`)
    .run(hashSecret(parsed.data.newPassword), nowIso(), id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  writeAuditLog({
    userId: req.user!.userId,
    userName: req.user!.fullName,
    action: 'admin.password_reset',
    entityType: 'user',
    entityId: id,
    details: 'Reset user password from Super Admin portal',
  });

  res.json({ ok: true });
});

adminRouter.post('/backup-r2', async (req: AuthenticatedRequest, res) => {
  if (!config.r2.enabled) {
    res.status(400).json({ error: 'Cloudflare R2 is not configured in server environment variables.' });
    return;
  }
  const result = await runImmediateR2Backup();
  if (!result.ok) {
    res.status(500).json({ error: 'Failed to back up database to Cloudflare R2.' });
    return;
  }
  writeAuditLog({
    userId: req.user!.userId,
    userName: req.user!.fullName,
    action: 'admin.r2_backup',
    entityType: 'system',
    details: `Uploaded SQLite backup to Cloudflare R2 (${result.bytes || 0} bytes)`,
  });
  res.json({ ok: true, bytes: result.bytes });
});
