import { Router, Response } from 'express';
import { z } from 'zod';
import { pool } from '../../db/pool';
import { authenticate, AuthenticatedRequest } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { writeAuditLog } from '../../utils/audit';

const router = Router();

router.use(authenticate);

const storeSchema = z.object({
  name: z.string().min(2).max(120),
  region: z.string().min(2).max(80),
  city: z.string().min(2).max(80),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  service_radius_m: z.number().int().positive().default(3000),
  opens_at: z.string().default('07:00'),
  closes_at: z.string().default('22:00'),
  max_concurrent_orders: z.number().int().positive().default(40),
});

// List stores (any admin-tier role may read)
router.get(
  '/',
  requireRole([
    'ops_admin',
    'store_manager',
    'inventory_manager',
    'catalogue_manager',
    'analyst',
    'auditor',
  ]),
  async (_req: AuthenticatedRequest, res: Response) => {
    const result = await pool.query(
      `SELECT id, name, region, city, ST_Y(geom::geometry) AS latitude, ST_X(geom::geometry) AS longitude,
              service_radius_m, opens_at, closes_at, is_active, is_paused, max_concurrent_orders
       FROM stores ORDER BY created_at DESC`
    );
    return res.json({ stores: result.rows });
  }
);

// Create store — ops_admin or super_admin only.
router.post('/', requireRole(['ops_admin']), async (req: AuthenticatedRequest, res: Response) => {
  const parsed = storeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(422).json({ error: 'validation_error', details: parsed.error.flatten() });
  }
  const s = parsed.data;

  const result = await pool.query(
    `INSERT INTO stores (name, region, city, geom, service_radius_m, opens_at, closes_at, max_concurrent_orders)
     VALUES ($1, $2, $3, ST_SetSRID(ST_MakePoint($4, $5), 4326), $6, $7, $8, $9)
     RETURNING id, name, region, city, service_radius_m, opens_at, closes_at, max_concurrent_orders`,
    [s.name, s.region, s.city, s.longitude, s.latitude, s.service_radius_m, s.opens_at, s.closes_at, s.max_concurrent_orders]
  );

  const store = result.rows[0];
  await writeAuditLog({
    actorUserId: req.userId!,
    action: 'store.create',
    entityType: 'store',
    entityId: store.id,
    afterValue: store,
  });

  return res.status(201).json({ store });
});

// Pause/resume a store (capacity / demand control) — store_manager scoped to their own store, or ops_admin.
const pauseSchema = z.object({ is_paused: z.boolean(), reason: z.string().optional() });

router.patch(
  '/:storeId/pause-state',
  requireRole(['ops_admin', 'store_manager'], { storeScoped: true }),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = pauseSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(422).json({ error: 'validation_error', details: parsed.error.flatten() });
    }
    const { storeId } = req.params;

    const before = await pool.query('SELECT is_paused FROM stores WHERE id = $1', [storeId]);
    if (before.rowCount === 0) return res.status(404).json({ error: 'store_not_found' });

    await pool.query('UPDATE stores SET is_paused = $1, updated_at = now() WHERE id = $2', [
      parsed.data.is_paused,
      storeId,
    ]);

    await writeAuditLog({
      actorUserId: req.userId!,
      action: 'store.pause_state_change',
      entityType: 'store',
      entityId: storeId,
      beforeValue: before.rows[0],
      afterValue: { is_paused: parsed.data.is_paused },
      reason: parsed.data.reason,
    });

    return res.json({ store_id: storeId, is_paused: parsed.data.is_paused });
  }
);

export default router;
