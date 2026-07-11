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

describe('Admin RBAC', () => {
  it('rejects an unauthenticated request', async () => {
    const res = await request(app).get('/api/admin/stores');
    expect(res.status).toBe(401);
  });

  it('rejects a plain customer (no admin role) from listing stores', async () => {
    const { accessToken } = await createUserWithRole('+233201111111');
    const res = await request(app)
      .get('/api/admin/stores')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(res.status).toBe(403);
  });

  it('allows ops_admin to create a store', async () => {
    const { accessToken } = await createUserWithRole('+233201111112', 'ops_admin');
    const res = await request(app)
      .post('/api/admin/stores')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name: 'Test Store',
        region: 'Greater Accra',
        city: 'Accra',
        latitude: 5.65,
        longitude: -0.19,
      });
    expect(res.status).toBe(201);
    expect(res.body.store.name).toBe('Test Store');
  });

  it('rejects a store_manager scoped to store A from pausing store B', async () => {
    const admin = await createUserWithRole('+233201111113', 'ops_admin');
    const storeARes = await request(app)
      .post('/api/admin/stores')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ name: 'Store A', region: 'Greater Accra', city: 'Accra', latitude: 5.6, longitude: -0.2 });
    const storeBRes = await request(app)
      .post('/api/admin/stores')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ name: 'Store B', region: 'Greater Accra', city: 'Tema', latitude: 5.7, longitude: -0.1 });

    const storeAId = storeARes.body.store.id;
    const storeBId = storeBRes.body.store.id;

    const manager = await createUserWithRole('+233201111114', 'store_manager', storeAId);

    const forbidden = await request(app)
      .patch(`/api/admin/stores/${storeBId}/pause-state`)
      .set('Authorization', `Bearer ${manager.accessToken}`)
      .send({ is_paused: true, reason: 'testing cross-store access' });
    expect(forbidden.status).toBe(403);

    const allowed = await request(app)
      .patch(`/api/admin/stores/${storeAId}/pause-state`)
      .set('Authorization', `Bearer ${manager.accessToken}`)
      .send({ is_paused: true, reason: 'demand spike' });
    expect(allowed.status).toBe(200);
    expect(allowed.body.is_paused).toBe(true);
  });

  it('records an audit log entry for every mutating admin action', async () => {
    const admin = await createUserWithRole('+233201111115', 'ops_admin');
    await request(app)
      .post('/api/admin/stores')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ name: 'Audited Store', region: 'Greater Accra', city: 'Accra', latitude: 5.6, longitude: -0.2 });

    const auditRows = await pool.query(
      `SELECT action, entity_type FROM audit_logs WHERE action = 'store.create'`
    );
    expect(auditRows.rowCount).toBeGreaterThan(0);
  });
});
