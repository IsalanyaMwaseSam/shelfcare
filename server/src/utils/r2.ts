import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { config } from '../config.js';

const DB_BACKUP_KEY = 'backups/shelfcare-latest.db';

let client: S3Client | null = null;
function getR2Client(): S3Client | null {
  if (!config.r2.enabled) return null;
  if (!client) {
    client = new S3Client({
      region: 'auto',
      endpoint: config.r2.endpoint,
      credentials: {
        accessKeyId: config.r2.accessKeyId,
        secretAccessKey: config.r2.secretAccessKey,
      },
    });
  }
  return client;
}

export async function restoreDatabaseFromR2(dbPath: string): Promise<boolean> {
  const s3 = getR2Client();
  if (!s3 || fs.existsSync(dbPath)) return false;

  try {
    const res = await s3.send(
      new GetObjectCommand({
        Bucket: config.r2.bucketName,
        Key: DB_BACKUP_KEY,
      })
    );
    if (!res.Body) return false;
    const bytes = await res.Body.transformToByteArray();
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(dbPath, Buffer.from(bytes));
    console.log(`Restored SQLite database from Cloudflare R2 (${bytes.length} bytes).`);
    return true;
  } catch (err) {
    // First deploy (no backup yet) or network unavailable — fall back to fresh DB
    console.log('No existing R2 database backup found (starting fresh SQLite database).');
    return false;
  }
}

let backupTimer: NodeJS.Timeout | null = null;
let backupInFlight = false;

export async function backupDatabaseToR2(execVacuumInto: (targetPath: string) => void): Promise<{ ok: boolean; bytes?: number }> {
  const s3 = getR2Client();
  if (!s3) return { ok: false };
  if (backupInFlight) return { ok: false };

  backupInFlight = true;
  const snapshotPath = `${config.dbPath}.r2snap`;
  try {
    if (fs.existsSync(snapshotPath)) fs.unlinkSync(snapshotPath);
    execVacuumInto(snapshotPath);
    const buffer = fs.readFileSync(snapshotPath);
    await s3.send(
      new PutObjectCommand({
        Bucket: config.r2.bucketName,
        Key: DB_BACKUP_KEY,
        Body: buffer,
        ContentType: 'application/x-sqlite3',
      })
    );
    return { ok: true, bytes: buffer.length };
  } catch (err) {
    console.error('R2 database backup failed:', err instanceof Error ? err.message : err);
    return { ok: false };
  } finally {
    if (fs.existsSync(snapshotPath)) {
      try {
        fs.unlinkSync(snapshotPath);
      } catch {
        // ignore cleanup error
      }
    }
    backupInFlight = false;
  }
}

export function scheduleR2Backup(execVacuumInto: (targetPath: string) => void): void {
  if (!config.r2.enabled) return;
  if (backupTimer) clearTimeout(backupTimer);
  backupTimer = setTimeout(() => {
    void backupDatabaseToR2(execVacuumInto);
  }, 10_000);
}

export async function uploadDataUrlImageToR2(
  dataUrl: string,
  folder = 'logos'
): Promise<{ url: string; storage: 'r2' | 'inline' }> {
  const s3 = getR2Client();
  if (!s3) {
    return { url: dataUrl, storage: 'inline' };
  }

  const match = /^data:(image\/(?:png|jpeg|jpg|webp|svg\+xml));base64,(.+)$/.exec(dataUrl);
  if (!match) {
    throw new Error('Invalid image format. Use PNG, JPG, WebP, or SVG.');
  }

  const contentType = match[1];
  const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : contentType === 'image/svg+xml' ? 'svg' : 'jpg';
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 1_500_000) {
    throw new Error('Image is too large (max 1.5 MB).');
  }

  const key = `${folder}/${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  await s3.send(
    new PutObjectCommand({
      Bucket: config.r2.bucketName,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      CacheControl: 'public, max-age=31536000, immutable',
    })
  );

  return {
    url: config.r2.publicUrl ? `${config.r2.publicUrl}/${key}` : `/api/uploads/r2/${key}`,
    storage: 'r2',
  };
}

export async function uploadApkBufferToR2(
  buffer: Buffer,
  filename: string
): Promise<{ downloadUrl: string; key: string; fileSizeBytes: number }> {
  const s3 = getR2Client();
  if (!s3) {
    throw new Error('Cloudflare R2 is not configured. Enter a direct download URL instead, or configure R2 variables.');
  }
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '-');
  const finalName = safeName.endsWith('.apk') ? safeName : `${safeName}.apk`;
  const uniqueFile = `${Date.now()}-${finalName}`;
  const key = `releases/${uniqueFile}`;

  await s3.send(
    new PutObjectCommand({
      Bucket: config.r2.bucketName,
      Key: key,
      Body: buffer,
      ContentType: 'application/vnd.android.package-archive',
      CacheControl: 'public, max-age=86400',
    })
  );

  return {
    downloadUrl: config.r2.publicUrl ? `${config.r2.publicUrl}/${key}` : `/api/releases/download/${uniqueFile}`,
    key,
    fileSizeBytes: buffer.length,
  };
}

export async function getObjectFromR2(key: string): Promise<{ body: Buffer; contentType: string } | null> {
  const s3 = getR2Client();
  if (!s3) return null;
  try {
    const res = await s3.send(
      new GetObjectCommand({
        Bucket: config.r2.bucketName,
        Key: key,
      })
    );
    if (!res.Body) return null;
    const bytes = await res.Body.transformToByteArray();
    return {
      body: Buffer.from(bytes),
      contentType: res.ContentType || 'application/octet-stream',
    };
  } catch {
    return null;
  }
}
