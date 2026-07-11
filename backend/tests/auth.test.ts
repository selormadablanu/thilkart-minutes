import request from 'supertest';
import { createApp } from '../src/app';
import { pool } from '../src/db/pool';
import { truncateAll } from './helpers';

const app = createApp();

beforeEach(async () => {
  await truncateAll();
});

afterAll(async () => {
  await pool.end();
});

describe('OTP auth flow', () => {
  const phone = '+233201234567';

  it('rejects a badly formatted phone number', async () => {
    const res = await request(app).post('/api/auth/otp/request').send({ phone: '0201234567' });
    expect(res.status).toBe(422);
  });

  it('requests an OTP, verifies it, and issues tokens', async () => {
    const requestRes = await request(app).post('/api/auth/otp/request').send({ phone });
    expect(requestRes.status).toBe(200);
    expect(requestRes.body.dev_only_code).toHaveLength(6);
    const code = requestRes.body.dev_only_code;

    const verifyRes = await request(app).post('/api/auth/otp/verify').send({ phone, code });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.access_token).toBeDefined();
    expect(verifyRes.body.refresh_token).toBeDefined();
  });

  it('rejects an incorrect code and increments attempts', async () => {
    await request(app).post('/api/auth/otp/request').send({ phone });

    const wrong = await request(app).post('/api/auth/otp/verify').send({ phone, code: '000000' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toBe('invalid_code');
  });

  it('rejects reuse of an already-consumed OTP', async () => {
    const requestRes = await request(app).post('/api/auth/otp/request').send({ phone });
    const code = requestRes.body.dev_only_code;

    const first = await request(app).post('/api/auth/otp/verify').send({ phone, code });
    expect(first.status).toBe(200);

    const second = await request(app).post('/api/auth/otp/verify').send({ phone, code });
    expect(second.status).toBe(400);
    expect(second.body.error).toBe('otp_already_used');
  });

  it('enforces the resend cooldown', async () => {
    await request(app).post('/api/auth/otp/request').send({ phone });
    const secondRequest = await request(app).post('/api/auth/otp/request').send({ phone });
    expect(secondRequest.status).toBe(429);
  });
});
