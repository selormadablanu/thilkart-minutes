import { Router, Response } from 'express';
import { z } from 'zod';
import { pool } from '../../db/pool';
import { authenticate, AuthenticatedRequest } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { writeAuditLog } from '../../utils/audit';

const router = Router();
router.use(authenticate);

const grantSchema = z.object({
  user_id: z.string().uuid(),
  role: z.string(),
  store_id: z.string().uuid().nullable().optional(),
});

// Only an existing super_admin can grant roles. The very first super_admin
// must be created directly in the database — see docs/KNOWN_ISSUES.md.
router.post('/grant', requireRole(['super_admin']), async (req: AuthenticatedRequest, res: Response) => {
  const parsed = grantSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(422).json({ error: 'validation_error', details: parsed.error.flatten() });
  }
  const { user_id, role, store_id } = parsed.data;

  const inserted = await pool.query(
    `INSERT INTO user_roles (user_id, role, store_id, granted_by)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, role, store_id) DO NOTHING
     RETURNING id, user_id, role, store_id`,
    [user_id, role, store_id ?? null, req.userId]
  );

  if (inserted.rowCount === 0) {
    return res.status(409).json({ error: 'role_already_granted' });
  }

  const grant = inserted.rows[0];
  await writeAuditLog({
    actorUserId: req.userId!,
    action: 'role.grant',
    entityType: 'user_role',
    entityId: grant.id,
    afterValue: grant,
  });

  return res.status(201).json({ grant });
});

export default router;
