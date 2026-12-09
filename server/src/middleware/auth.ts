import type { NextFunction, Request, Response } from 'express';
import { db } from '../db/connection.js';
import { verifyAccessToken, type AuthTokenPayload } from '../utils/security.js';

export interface AuthenticatedRequest extends Request {
  user?: AuthTokenPayload & { fullName: string };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const token = header.slice(7).trim();
  try {
    const payload = verifyAccessToken(token);
    const userRow = db
      .prepare(`SELECT id, full_name, email, role, pharmacy_id, is_active FROM users WHERE id = ?`)
      .get(payload.userId) as
      | { id: string; full_name: string; email: string; role: 'super_admin' | 'owner' | 'staff'; pharmacy_id: string | null; is_active: number }
      | undefined;

    if (!userRow || !userRow.is_active) {
      res.status(401).json({ error: 'Account is inactive or not found' });
      return;
    }

    if (userRow.pharmacy_id) {
      const pharmacy = db.prepare(`SELECT status FROM pharmacies WHERE id = ?`).get(userRow.pharmacy_id) as { status: string } | undefined;
      if (pharmacy && pharmacy.status === 'suspended' && userRow.role !== 'super_admin') {
        res.status(403).json({ error: 'This pharmacy account is currently suspended. Please contact support.' });
        return;
      }
    }

    req.user = {
      userId: userRow.id,
      pharmacyId: userRow.pharmacy_id,
      role: userRow.role,
      email: userRow.email,
      fullName: userRow.full_name,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
  }
}

export function requireRole(...roles: Array<'super_admin' | 'owner' | 'staff'>) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}
