import { Response, NextFunction } from 'express';
import { pool } from '../db/pool';
import { AuthenticatedRequest } from './authenticate';

/**
 * requireRole enforces least-privilege, per-action access control.
 * super_admin always passes. Other roles must hold the role AND, if
 * storeScoped is true, must have a user_roles row for req.params.storeId
 * (or a store_id IS NULL "all stores" grant).
 */
export function requireRole(allowedRoles: string[], opts: { storeScoped?: boolean } = {}) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.userId) {
      return res.status(401).json({ error: 'not_authenticated' });
    }

    const roleRows = await pool.query(
      'SELECT role, store_id FROM user_roles WHERE user_id = $1',
      [req.userId]
    );

    const roles = roleRows.rows as { role: string; store_id: string | null }[];

    if (roles.some((r) => r.role === 'super_admin')) {
      return next();
    }

    const storeId = opts.storeScoped ? req.params.storeId : undefined;

    const hasAccess = roles.some((r) => {
      if (!allowedRoles.includes(r.role)) return false;
      if (opts.storeScoped) {
        return r.store_id === null || r.store_id === storeId;
      }
      return true;
    });

    if (!hasAccess) {
      return res.status(403).json({ error: 'forbidden', required_roles: allowedRoles });
    }

    return next();
  };
}
