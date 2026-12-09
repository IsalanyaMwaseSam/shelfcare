import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { getObjectFromR2, uploadDataUrlImageToR2 } from '../utils/r2.js';

export const uploadsRouter = Router();

const uploadSchema = z.object({
  dataUrl: z.string().min(20).max(2_200_000),
  folder: z.enum(['logos', 'products']).optional().default('logos'),
});

uploadsRouter.post('/image', requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = uploadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid image payload.' });
    return;
  }

  try {
    const result = await uploadDataUrlImageToR2(parsed.data.dataUrl, parsed.data.folder);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed' });
  }
});

// Serves uploaded logos/products directly from Cloudflare R2 when R2_PUBLIC_URL isn't set
uploadsRouter.get('/r2/:folder/:filename', async (req, res) => {
  const folder = String(req.params.folder);
  const filename = String(req.params.filename);
  if (!['logos', 'products'].includes(folder) || !/^[a-zA-Z0-9._-]+$/.test(filename)) {
    res.status(400).end();
    return;
  }

  const obj = await getObjectFromR2(`${folder}/${filename}`);
  if (!obj) {
    res.status(404).end();
    return;
  }

  res.setHeader('Content-Type', obj.contentType);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(obj.body);
});
