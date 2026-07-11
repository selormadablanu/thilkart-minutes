import { Router, Response } from 'express';
import { z } from 'zod';
import { pool } from '../../db/pool';
import { authenticate, AuthenticatedRequest } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { writeAuditLog } from '../../utils/audit';
import { assertValidTransition, InvalidOrderTransitionError, OrderStatus } from '../orders/orderStateMachine';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  requireRole(['ops_admin', 'store_manager', 'support_agent', 'finance', 'analyst', 'auditor'], {
    storeScoped: false,
  }),
  async (req: AuthenticatedRequest, res: Response) => {
    const status = req.query.status as string | undefined;
    const storeId = req.query.store_id as string | undefined;

    const conditions: string[] = [];
    const values: unknown[] = [];
    if (status) {
      values.push(status);
      conditions.push(`status = $${values.length}`);
    }
    if (storeId) {
      values.push(storeId);
      conditions.push(`store_id = $${values.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await pool.query(
      `SELECT id, order_number, store_id, status, total_pesewas, payment_method, placed_at, created_at
       FROM orders ${where}
       ORDER BY created_at DESC LIMIT 100`,
      values
    );
    return res.json({ orders: result.rows });
  }
);

const transitionSchema = z.object({
  to_status: z.string(),
  note: z.string().optional(),
});

router.post(
  '/:orderId/transition',
  requireRole(['ops_admin', 'store_manager', 'picker', 'rider_manager'], { storeScoped: false }),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = transitionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(422).json({ error: 'validation_error', details: parsed.error.flatten() });
    }
    const { orderId } = req.params;
    const toStatus = parsed.data.to_status as OrderStatus;

    const current = await pool.query('SELECT status FROM orders WHERE id = $1', [orderId]);
    if (current.rowCount === 0) {
      return res.status(404).json({ error: 'order_not_found' });
    }
    const fromStatus = current.rows[0].status as OrderStatus;

    try {
      assertValidTransition(fromStatus, toStatus);
    } catch (err) {
      if (err instanceof InvalidOrderTransitionError) {
        return res.status(409).json({ error: 'invalid_transition', message: err.message });
      }
      throw err;
    }

    await pool.query('UPDATE orders SET status = $1, updated_at = now() WHERE id = $2', [
      toStatus,
      orderId,
    ]);
    await pool.query(
      `INSERT INTO order_events (order_id, from_status, to_status, actor_user_id, note)
       VALUES ($1, $2, $3, $4, $5)`,
      [orderId, fromStatus, toStatus, req.userId, parsed.data.note ?? null]
    );

    await writeAuditLog({
      actorUserId: req.userId!,
      action: 'order.transition',
      entityType: 'order',
      entityId: orderId,
      beforeValue: { status: fromStatus },
      afterValue: { status: toStatus },
      reason: parsed.data.note,
    });

    return res.json({ order_id: orderId, status: toStatus });
  }
);

export default router;
