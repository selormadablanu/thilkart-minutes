import { Router, Response } from 'express';
import { z } from 'zod';
import { pool } from '../../db/pool';
import { authenticate, AuthenticatedRequest } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { writeAuditLog } from '../../utils/audit';

const router = Router();
router.use(authenticate);

const productSchema = z.object({
  category_id: z.string().uuid().optional(),
  brand_id: z.string().uuid().optional(),
  name: z.string().min(2).max(160),
  slug: z.string().min(2).max(180),
  description: z.string().optional(),
  pack_size: z.string().optional(),
  unit: z.string().optional(),
  country_of_origin: z.string().optional(),
  manufacturer: z.string().optional(),
  is_restricted: z.boolean().default(false),
  is_seed_data: z.boolean().default(true),
});

router.get(
  '/products',
  requireRole(['catalogue_manager', 'ops_admin', 'analyst', 'auditor']),
  async (_req: AuthenticatedRequest, res: Response) => {
    const result = await pool.query(
      `SELECT p.id, p.name, p.slug, p.pack_size, p.unit, p.is_restricted, p.is_active, p.is_seed_data,
              c.name AS category_name, b.name AS brand_name
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN brands b ON b.id = p.brand_id
       ORDER BY p.created_at DESC LIMIT 200`
    );
    return res.json({ products: result.rows });
  }
);

router.post(
  '/products',
  requireRole(['catalogue_manager', 'ops_admin']),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = productSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(422).json({ error: 'validation_error', details: parsed.error.flatten() });
    }
    const p = parsed.data;

    // Restricted products (alcohol/tobacco/rx) require an explicit compliance
    // flag to ever be created active — they are force-deactivated here because
    // Ghanaian licensing/age-verification/payment-provider approval has not
    // been confirmed for this deployment (see docs/EXTERNAL_DEPENDENCIES.md).
    const isActive = p.is_restricted ? false : true;

    const result = await pool.query(
      `INSERT INTO products
         (category_id, brand_id, name, slug, description, pack_size, unit, country_of_origin, manufacturer, is_restricted, is_active, is_seed_data)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       RETURNING id, name, slug, is_restricted, is_active, is_seed_data`,
      [
        p.category_id ?? null,
        p.brand_id ?? null,
        p.name,
        p.slug,
        p.description ?? null,
        p.pack_size ?? null,
        p.unit ?? null,
        p.country_of_origin ?? null,
        p.manufacturer ?? null,
        p.is_restricted,
        isActive,
        p.is_seed_data,
      ]
    );

    const product = result.rows[0];
    await writeAuditLog({
      actorUserId: req.userId!,
      action: 'product.create',
      entityType: 'product',
      entityId: product.id,
      afterValue: product,
    });

    return res.status(201).json({ product });
  }
);

// Set/replace price for a product at a store — effective-dated.
const priceSchema = z.object({
  store_id: z.string().uuid(),
  list_price_pesewas: z.number().int().nonnegative(),
  selling_price_pesewas: z.number().int().nonnegative(),
});

router.post(
  '/products/:productId/prices',
  requireRole(['catalogue_manager', 'ops_admin']),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = priceSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(422).json({ error: 'validation_error', details: parsed.error.flatten() });
    }
    const { productId } = req.params;
    const { store_id, list_price_pesewas, selling_price_pesewas } = parsed.data;

    if (selling_price_pesewas > list_price_pesewas) {
      return res.status(422).json({ error: 'selling_price_exceeds_list_price' });
    }

    // Close out any currently-open price row for this product/store, then insert the new one.
    await pool.query(
      `UPDATE product_prices SET effective_to = now()
       WHERE product_id = $1 AND store_id = $2 AND effective_to IS NULL`,
      [productId, store_id]
    );

    const inserted = await pool.query(
      `INSERT INTO product_prices (product_id, store_id, list_price_pesewas, selling_price_pesewas)
       VALUES ($1, $2, $3, $4)
       RETURNING id, product_id, store_id, list_price_pesewas, selling_price_pesewas, effective_from`,
      [productId, store_id, list_price_pesewas, selling_price_pesewas]
    );

    const price = inserted.rows[0];
    await writeAuditLog({
      actorUserId: req.userId!,
      action: 'product.price_change',
      entityType: 'product',
      entityId: productId,
      afterValue: price,
    });

    return res.status(201).json({ price });
  }
);

// Adjust inventory (stock count correction) — inventory_manager or ops_admin.
const inventorySchema = z.object({
  store_id: z.string().uuid(),
  quantity_on_hand: z.number().int().nonnegative(),
  reorder_threshold: z.number().int().nonnegative().default(5),
  reason: z.string().min(3),
});

router.put(
  '/products/:productId/inventory',
  requireRole(['inventory_manager', 'ops_admin']),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = inventorySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(422).json({ error: 'validation_error', details: parsed.error.flatten() });
    }
    const { productId } = req.params;
    const { store_id, quantity_on_hand, reorder_threshold, reason } = parsed.data;

    const before = await pool.query(
      'SELECT quantity_on_hand, quantity_reserved FROM inventory WHERE product_id = $1 AND store_id = $2',
      [productId, store_id]
    );

    if (before.rowCount && before.rowCount > 0 && quantity_on_hand < before.rows[0].quantity_reserved) {
      return res.status(422).json({
        error: 'quantity_below_reserved',
        quantity_reserved: before.rows[0].quantity_reserved,
      });
    }

    const upserted = await pool.query(
      `INSERT INTO inventory (product_id, store_id, quantity_on_hand, reorder_threshold)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (product_id, store_id)
       DO UPDATE SET quantity_on_hand = EXCLUDED.quantity_on_hand,
                     reorder_threshold = EXCLUDED.reorder_threshold,
                     updated_at = now()
       RETURNING product_id, store_id, quantity_on_hand, quantity_reserved, reorder_threshold`,
      [productId, store_id, quantity_on_hand, reorder_threshold]
    );

    const after = upserted.rows[0];
    await writeAuditLog({
      actorUserId: req.userId!,
      action: 'inventory.adjust',
      entityType: 'product',
      entityId: productId,
      beforeValue: before.rows[0] ?? null,
      afterValue: after,
      reason,
    });

    return res.json({ inventory: after });
  }
);

export default router;
