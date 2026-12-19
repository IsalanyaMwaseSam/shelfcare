import { Router } from 'express';
import { z } from 'zod';
import { db, triggerDebouncedR2Backup } from '../db/connection.js';
import { insertStarterCatalogForPharmacy } from '../db/seed.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { hashSecret, newId, nowIso, signAccessToken, verifySecret } from '../utils/security.js';
import { writeAuditLog } from '../utils/audit.js';

export const authRouter = Router();

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(100),
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  phone: z.string().trim().max(40).optional().default(''),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
  pharmacyName: z.string().trim().min(2, 'Enter your pharmacy name').max(120),
  currency: z.string().trim().min(3).max(6).default('UGX'),
  accentColor: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/).optional().default('#0F6E5D'),
  paymentMethods: z.array(z.string().trim().min(1).max(40)).min(1).optional().default(['Cash', 'MTN MoMo', 'Airtel Money', 'Card']),
  address: z.string().trim().max(200).optional().default(''),
  licenseNumber: z.string().trim().max(80).optional().default(''),
  pin: z.string().trim().regex(/^\d{4,6}$/).optional(),
  prefillStarterCatalog: z.boolean().optional().default(true),
});

const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1),
});

function formatPharmacy(row: Record<string, unknown> | undefined) {
  if (!row) return null;
  let paymentMethods: string[] = ['Cash', 'Mobile Money', 'Card'];
  try {
    paymentMethods = JSON.parse(String(row.payment_methods || '[]'));
  } catch {
    // keep default
  }
  return {
    id: String(row.id),
    name: String(row.name),
    tagline: String(row.tagline || ''),
    phone: String(row.phone || ''),
    email: String(row.email || ''),
    address: String(row.address || ''),
    licenseNumber: String(row.license_number || ''),
    currency: String(row.currency || 'KES'),
    taxRate: Number(row.tax_rate || 0),
    receiptFooter: String(row.receipt_footer || ''),
    accentColor: String(row.accent_color || '#0F6E5D'),
    logoData: String(row.logo_data || ''),
    paymentMethods,
    status: String(row.status || 'active'),
    updatedAt: String(row.updated_at),
  };
}

authRouter.post('/register', (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration details' });
    return;
  }

  const data = parsed.data;
  const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(data.email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const now = nowIso();
  const pharmacyId = newId();
  const userId = newId();

  try {
    db.exec('BEGIN');
    db.prepare(`
      INSERT INTO pharmacies (
        id, name, tagline, phone, email, address, license_number,
        currency, tax_rate, receipt_footer, accent_color, logo_data,
        payment_methods, status, created_at, updated_at
      ) VALUES (?, ?, '', ?, ?, ?, ?, ?, 0, ?, ?, '', ?, 'active', ?, ?)
    `).run(
      pharmacyId,
      data.pharmacyName,
      data.phone,
      data.email,
      data.address,
      data.licenseNumber,
      data.currency,
      `Thank you for choosing ${data.pharmacyName}.`,
      data.accentColor,
      JSON.stringify(data.paymentMethods),
      now,
      now
    );

    db.prepare(`
      INSERT INTO users (
        id, pharmacy_id, full_name, email, phone, password_hash, pin_hash,
        role, is_active, last_login_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'owner', 1, ?, ?, ?)
    `).run(
      userId,
      pharmacyId,
      data.fullName,
      data.email,
      data.phone,
      hashSecret(data.password),
      data.pin ? hashSecret(data.pin) : null,
      now,
      now,
      now
    );

    if (data.prefillStarterCatalog) {
      insertStarterCatalogForPharmacy(pharmacyId, now);
    }

    db.exec('COMMIT');
    triggerDebouncedR2Backup();
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Could not complete registration. Please try again.' });
    return;
  }

  writeAuditLog({
    pharmacyId,
    userId,
    userName: data.fullName,
    action: 'pharmacy.registered',
    entityType: 'pharmacy',
    entityId: pharmacyId,
    details: `Registered pharmacy "${data.pharmacyName}"`,
  });

  const token = signAccessToken({
    userId,
    pharmacyId,
    role: 'owner',
    email: data.email,
  });

  const pharmacyRow = db.prepare(`SELECT * FROM pharmacies WHERE id = ?`).get(pharmacyId) as Record<string, unknown>;

  res.status(201).json({
    token,
    user: {
      id: userId,
      pharmacyId,
      fullName: data.fullName,
      email: data.email,
      phone: data.phone,
      role: 'owner',
      hasPin: Boolean(data.pin),
    },
    pharmacy: formatPharmacy(pharmacyRow),
  });
});

authRouter.post('/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid email and password.' });
    return;
  }

  const { email, password } = parsed.data;
  const user = db.prepare(`SELECT * FROM users WHERE email = ?`).get(email) as Record<string, unknown> | undefined;

  if (!user || !verifySecret(password, String(user.password_hash || ''))) {
    res.status(401).json({ error: 'Incorrect email or password.' });
    return;
  }

  if (!user.is_active) {
    res.status(403).json({ error: 'Your account has been deactivated. Contact your administrator.' });
    return;
  }

  let pharmacyRow: Record<string, unknown> | undefined;
  if (user.pharmacy_id) {
    pharmacyRow = db.prepare(`SELECT * FROM pharmacies WHERE id = ?`).get(String(user.pharmacy_id)) as
      | Record<string, unknown>
      | undefined;
    if (pharmacyRow && pharmacyRow.status === 'suspended' && user.role !== 'super_admin') {
      res.status(403).json({ error: 'This pharmacy account is suspended. Please contact support.' });
      return;
    }
  }

  const now = nowIso();
  db.prepare(`UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?`).run(now, now, String(user.id));

  const token = signAccessToken({
    userId: String(user.id),
    pharmacyId: user.pharmacy_id ? String(user.pharmacy_id) : null,
    role: user.role as 'super_admin' | 'owner' | 'staff',
    email: String(user.email),
  });

  writeAuditLog({
    pharmacyId: user.pharmacy_id ? String(user.pharmacy_id) : null,
    userId: String(user.id),
    userName: String(user.full_name),
    action: 'user.login',
    entityType: 'user',
    entityId: String(user.id),
    details: 'Signed in',
  });

  res.json({
    token,
    user: {
      id: String(user.id),
      pharmacyId: user.pharmacy_id ? String(user.pharmacy_id) : null,
      fullName: String(user.full_name),
      email: String(user.email),
      phone: String(user.phone || ''),
      role: user.role,
      hasPin: Boolean(user.pin_hash),
    },
    pharmacy: formatPharmacy(pharmacyRow),
  });
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user!.userId) as Record<string, unknown> | undefined;
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const pharmacyRow = user.pharmacy_id
    ? (db.prepare(`SELECT * FROM pharmacies WHERE id = ?`).get(String(user.pharmacy_id)) as Record<string, unknown> | undefined)
    : undefined;

  res.json({
    user: {
      id: String(user.id),
      pharmacyId: user.pharmacy_id ? String(user.pharmacy_id) : null,
      fullName: String(user.full_name),
      email: String(user.email),
      phone: String(user.phone || ''),
      role: user.role,
      hasPin: Boolean(user.pin_hash),
    },
    pharmacy: formatPharmacy(pharmacyRow),
  });
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

authRouter.post('/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password details' });
    return;
  }

  const user = db.prepare(`SELECT password_hash FROM users WHERE id = ?`).get(req.user!.userId) as
    | { password_hash: string }
    | undefined;
  if (!user || !verifySecret(parsed.data.currentPassword, user.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }

  db.prepare(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`).run(
    hashSecret(parsed.data.newPassword),
    nowIso(),
    req.user!.userId
  );

  writeAuditLog({
    pharmacyId: req.user!.pharmacyId,
    userId: req.user!.userId,
    userName: req.user!.fullName,
    action: 'user.password_changed',
    entityType: 'user',
    entityId: req.user!.userId,
    details: 'Updated account password',
  });

  res.json({ ok: true });
});

const setPinSchema = z.object({
  pin: z.string().trim().regex(/^\d{4,6}$/, 'PIN must be 4 to 6 digits'),
});

authRouter.post('/set-pin', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = setPinSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid PIN' });
    return;
  }

  db.prepare(`UPDATE users SET pin_hash = ?, updated_at = ? WHERE id = ?`).run(
    hashSecret(parsed.data.pin),
    nowIso(),
    req.user!.userId
  );

  triggerDebouncedR2Backup();
  res.json({ ok: true });
});

const resetWithPinSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  pin: z.string().trim().regex(/^\d{4,6}$/, 'Recovery PIN must be 4 to 6 digits'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

authRouter.post('/reset-password-with-pin', (req, res) => {
  const parsed = resetWithPinSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset details' });
    return;
  }

  const { email, pin, newPassword } = parsed.data;
  const user = db
    .prepare(`SELECT id, pharmacy_id, full_name, pin_hash, is_active FROM users WHERE email = ?`)
    .get(email) as
    | { id: string; pharmacy_id: string | null; full_name: string; pin_hash: string | null; is_active: number }
    | undefined;

  if (!user || !user.is_active || !user.pin_hash || !verifySecret(pin, user.pin_hash)) {
    res.status(400).json({
      error: 'Email or Recovery PIN is incorrect, or no Recovery PIN was set. Ask your Pharmacy Owner or Platform Admin to reset your password.',
    });
    return;
  }

  db.prepare(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`).run(
    hashSecret(newPassword),
    nowIso(),
    user.id
  );

  writeAuditLog({
    pharmacyId: user.pharmacy_id,
    userId: user.id,
    userName: user.full_name,
    action: 'user.password_reset_pin',
    entityType: 'user',
    entityId: user.id,
    details: 'Self-service password reset using Recovery PIN',
  });

  triggerDebouncedR2Backup();
  res.json({ ok: true });
});
