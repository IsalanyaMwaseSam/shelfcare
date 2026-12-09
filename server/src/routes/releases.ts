import express, { Router } from 'express';
import { z } from 'zod';
import { db, triggerDebouncedR2Backup } from '../db/connection.js';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';
import { getObjectFromR2, uploadApkBufferToR2 } from '../utils/r2.js';
import { newId, nowIso } from '../utils/security.js';

export const releasesRouter = Router();

function formatRelease(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    platform: String(row.platform || 'android'),
    versionName: String(row.version_name),
    versionCode: Number(row.version_code),
    downloadUrl: String(row.download_url),
    releaseNotes: String(row.release_notes || ''),
    forceUpdate: Boolean(row.force_update),
    fileSizeBytes: Number(row.file_size_bytes || 0),
    publishedBy: String(row.published_by || ''),
    createdAt: String(row.created_at),
  };
}

// Public: mobile & web clients check on launch and login whether a newer APK is available
releasesRouter.get('/latest', (req, res) => {
  const platform = typeof req.query.platform === 'string' ? req.query.platform : 'android';
  const row = db
    .prepare(`SELECT * FROM app_releases WHERE platform = ? ORDER BY version_code DESC, created_at DESC LIMIT 1`)
    .get(platform) as Record<string, unknown> | undefined;

  res.json({ release: row ? formatRelease(row) : null });
});

// Public: streams uploaded APK cleanly from Cloudflare R2 to Android devices
releasesRouter.get('/download/:filename', async (req, res) => {
  const filename = String(req.params.filename);
  if (!/^[a-zA-Z0-9._-]+\.apk$/.test(filename)) {
    res.status(400).json({ error: 'Invalid APK filename' });
    return;
  }

  const obj = await getObjectFromR2(`releases/${filename}`);
  if (!obj) {
    res.status(404).json({ error: 'APK file not found' });
    return;
  }

  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Content-Length', String(obj.body.length));
  res.send(obj.body);
});

// Super Admin: list all releases
releasesRouter.get('/', requireAuth, requireRole('super_admin'), (_req, res) => {
  const rows = db
    .prepare(`SELECT * FROM app_releases ORDER BY version_code DESC, created_at DESC LIMIT 50`)
    .all() as Array<Record<string, unknown>>;
  res.json({ releases: rows.map(formatRelease) });
});

// Super Admin: upload APK binary directly to Cloudflare R2 (up to 40 MB)
releasesRouter.post(
  '/upload-apk',
  requireAuth,
  requireRole('super_admin'),
  express.raw({ type: ['application/octet-stream', 'application/vnd.android.package-archive'], limit: '40mb' }),
  async (req: AuthenticatedRequest, res) => {
    const buffer = req.body;
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      res.status(400).json({ error: 'No APK binary received.' });
      return;
    }

    const rawName = String(req.headers['x-filename'] || 'ShelfCare.apk');
    try {
      const uploaded = await uploadApkBufferToR2(buffer, rawName);
      res.json(uploaded);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'APK upload failed' });
    }
  }
);

const createReleaseSchema = z.object({
  platform: z.enum(['android', 'ios']).optional().default('android'),
  versionName: z.string().trim().min(1, 'Enter version name (e.g. 1.1.0)').max(40),
  versionCode: z.number().int().min(1),
  downloadUrl: z.string().trim().min(1, 'Upload an APK or provide a download URL').max(500),
  releaseNotes: z.string().trim().max(1000).optional().default(''),
  forceUpdate: z.boolean().optional().default(false),
  fileSizeBytes: z.number().int().min(0).optional().default(0),
});

releasesRouter.post('/', requireAuth, requireRole('super_admin'), (req: AuthenticatedRequest, res) => {
  const parsed = createReleaseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid release details' });
    return;
  }

  const d = parsed.data;
  const id = newId();
  const now = nowIso();

  db.prepare(`
    INSERT INTO app_releases (
      id, platform, version_name, version_code, download_url,
      release_notes, force_update, file_size_bytes, published_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, d.platform, d.versionName, d.versionCode, d.downloadUrl,
    d.releaseNotes, d.forceUpdate ? 1 : 0, d.fileSizeBytes, req.user!.fullName, now
  );

  writeAuditLog({
    userId: req.user!.userId,
    userName: req.user!.fullName,
    action: 'admin.release_published',
    entityType: 'app_release',
    entityId: id,
    details: `Published ${d.platform} v${d.versionName} (code ${d.versionCode})${d.forceUpdate ? ' [Required]' : ''}`,
  });

  triggerDebouncedR2Backup();

  res.status(201).json({
    release: {
      id,
      ...d,
      publishedBy: req.user!.fullName,
      createdAt: now,
    },
  });
});

releasesRouter.delete('/:id', requireAuth, requireRole('super_admin'), (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const result = db.prepare(`DELETE FROM app_releases WHERE id = ?`).run(id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Release not found.' });
    return;
  }
  triggerDebouncedR2Backup();
  res.json({ ok: true });
});
