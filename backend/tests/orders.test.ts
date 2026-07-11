import request from 'supertest';
import { createApp } from '../src/app';
import { pool } from '../src/db/pool';
import { createUserWithRole, truncateAll } from './helpers';

const app = createApp();

beforeEach(async () => {
  await truncateAll();
});

afterAll(async () => {
  await pool.end();
});

async function createTestOrder(): Promise<{ orderId: string; storeId: string; userId: string }> {
  const customer = await createUserWithRole('+233209999999');
  const storeRes = await pool.query(
    `INSERT INTO stores (name, region, city, geom)
     VALUES ('Order Test Store', 'Greater Accra', 'Accra', ST_SetSRID(ST_MakePoint(-0.2, 5.6), 4326))
     RETURNING id`
  );
  const storeId = storeRes.rows[0].id;

  const addressRes = await pool.query(
    `INSERT INTO addresses (user_id, region, city, geom)
     VALUES ($1, 'Greater Accra', 'Accra', ST_SetSRID(ST_MakePoint(-0.2, 5.6), 4326))
     RETURNING id`,
    [customer.userId]
  );
  const addressId = addressRes.rows[0].id;

  const orderRes = await pool.query(
    `INSERT INTO orders
       (order_number, user_id, store_id, address_id, status, subtotal_pesewas, total_pesewas, payment_method, idempotency_key)
     VALUES ('TKM-TEST-0001', $1, $2, $3, 'created', 1200, 1200, 'momo', 'idem-test-0001')
     RETURNING id`,
    [customer.userId, storeId, addressId]
  );

  return { orderId: orderRes.rows[0].id, storeId, userId: customer.userId };
}

describe('Order state machine', () => {
  it('allows a valid transition (created -> confirmed)', async () => {
    const { orderId } = await createTestOrder();
    const admin = await createUserWithRole('+233208888888', 'ops_admin');

    const res = await request(app)
      .post(`/api/admin/orders/${orderId}/transition`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ to_status: 'confirmed' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('confirmed');
  });

  it('rejects an illegal transition (created -> delivered), skipping the whole pipeline', async () => {
    const { orderId } = await createTestOrder();
    const admin = await createUserWithRole('+233208888889', 'ops_admin');

    const res = await request(app)
      .post(`/api/admin/orders/${orderId}/transition`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ to_status: 'delivered' });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('invalid_transition');
  });

  it('rejects transitioning out of a terminal state (refunded -> confirmed)', async () => {
    const { orderId } = await createTestOrder();
    const admin = await createUserWithRole('+233208888890', 'ops_admin');

    await pool.query(`UPDATE orders SET status = 'refunded' WHERE id = $1`, [orderId]);

    const res = await request(app)
      .post(`/api/admin/orders/${orderId}/transition`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ to_status: 'confirmed' });

    expect(res.status).toBe(409);
  });

  it('writes an append-only order_events row for every transition', async () => {
    const { orderId } = await createTestOrder();
    const admin = await createUserWithRole('+233208888891', 'ops_admin');

    await request(app)
      .post(`/api/admin/orders/${orderId}/transition`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ to_status: 'confirmed' });

    const events = await pool.query('SELECT from_status, to_status FROM order_events WHERE order_id = $1', [
      orderId,
    ]);
    expect(events.rowCount).toBe(1);
    expect(events.rows[0].to_status).toBe('confirmed');
  });
});
