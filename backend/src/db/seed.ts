import { pool } from './pool';

async function seed() {
  // Sample store in Accra (marked is_seed_data via products; store itself has no such flag,
  // so we tag it clearly by name).
  const store = await pool.query(
    `INSERT INTO stores (name, region, city, geom, opens_at, closes_at)
     VALUES ('ThilKart Minutes — East Legon (SAMPLE)', 'Greater Accra', 'Accra',
             ST_SetSRID(ST_MakePoint(-0.1607, 5.6494), 4326), '07:00', '22:00')
     RETURNING id`
  );
  const storeId = store.rows[0].id;

  const category = await pool.query(
    `INSERT INTO categories (name, slug) VALUES ('Vegetables', 'vegetables') RETURNING id`
  );
  const categoryId = category.rows[0].id;

  const product = await pool.query(
    `INSERT INTO products (category_id, name, slug, pack_size, unit, is_seed_data)
     VALUES ($1, 'Garden Eggs (SAMPLE)', 'garden-eggs-sample', '1kg', 'kg', true)
     RETURNING id`,
    [categoryId]
  );
  const productId = product.rows[0].id;

  await pool.query(
    `INSERT INTO product_prices (product_id, store_id, list_price_pesewas, selling_price_pesewas)
     VALUES ($1, $2, 1500, 1200)`,
    [productId, storeId]
  );

  await pool.query(
    `INSERT INTO inventory (product_id, store_id, quantity_on_hand, reorder_threshold)
     VALUES ($1, $2, 50, 10)`,
    [productId, storeId]
  );

  // eslint-disable-next-line no-console
  console.log('Seed complete.', { storeId, categoryId, productId });
  await pool.end();
}

seed().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Seed failed:', err);
  process.exit(1);
});
