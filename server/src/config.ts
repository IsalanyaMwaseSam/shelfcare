import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

const dbPath = path.resolve(process.cwd(), process.env.DB_PATH || './data/shelfcare.db');
const dataDir = path.dirname(dbPath);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

function resolveJwtSecret(): string {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 24 && !process.env.JWT_SECRET.includes('replace-with')) {
    return process.env.JWT_SECRET;
  }
  const secretFile = path.join(dataDir, '.jwt_secret');
  if (fs.existsSync(secretFile)) {
    return fs.readFileSync(secretFile, 'utf8').trim();
  }
  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretFile, generated, { mode: 0o600 });
  return generated;
}

const r2AccountId = (process.env.R2_ACCOUNT_ID || '').trim();
const r2AccessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim();
const r2SecretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
const r2BucketName = (process.env.R2_BUCKET_NAME || '').trim();
const r2PublicUrl = (process.env.R2_PUBLIC_URL || '').trim().replace(/\/$/, '');

export const config = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: resolveJwtSecret(),
  jwtAccessExpiresIn: '30d' as const,
  corsOrigin: process.env.CORS_ORIGIN || '*',
  dbPath,
  r2: {
    enabled: Boolean(r2AccountId && r2AccessKeyId && r2SecretAccessKey && r2BucketName),
    accountId: r2AccountId,
    accessKeyId: r2AccessKeyId,
    secretAccessKey: r2SecretAccessKey,
    bucketName: r2BucketName,
    publicUrl: r2PublicUrl,
    endpoint: r2AccountId ? `https://${r2AccountId}.r2.cloudflarestorage.com` : '',
  },
};
