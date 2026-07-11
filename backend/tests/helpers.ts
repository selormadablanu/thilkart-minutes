import { pool } from '../src/db/pool';
import jwt from 'jsonwebtoken';

export async function createUserWithRole(
  phone: string,
  role?: string,
  storeId?: string | null
): Promise<{ userId: string; accessToken: string }> {
  const result = await pool.query(
    `INSERT INTO users (phone, is_phone_verified) VALUES ($1, true) RETURNING id`,
    [phone]
  );
  const userId = result.rows[0].id;

  if (role) {
    await pool.query(
      `INSERT INTO user_roles (user_id, role, store_id) VALUES ($1, $2, $3)`,
      [userId, role, storeId ?? null]
    );
  }

  const accessToken = jwt.sign(
    { sub: userId, type: 'access' },
    process.env.JWT_ACCESS_SECRET as string,
    { expiresIn: '15m' }
  );

  return { userId, accessToken };
}

export async function truncateAll(): Promise<void> {
  await pool.query(`
    TRUNCATE TABLE
      audit_logs, order_events, order_items, orders, payments, webhook_events,
      cart_items, carts, inventory, product_prices, products, brands, categories,
      addresses, refresh_tokens, otp_codes, user_roles, stores, users
    RESTART IDENTITY CASCADE
  `);
}
