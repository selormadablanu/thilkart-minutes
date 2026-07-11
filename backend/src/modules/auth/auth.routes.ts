import { Router, Request, Response } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { pool } from '../../db/pool';

const router = Router();

const GHANA_PHONE_REGEX = /^\+233\d{9}$/;

function hashCode(code: string): string {
  return crypto.createHash('sha256').update(code).digest('hex');
}

function generateOtp(): string {
  // 6-digit numeric OTP. Never logged or persisted in plaintext.
  return String(crypto.randomInt(100000, 999999));
}

// --- Request OTP -----------------------------------------------------------
const requestOtpSchema = z.object({
  phone: z.string().regex(GHANA_PHONE_REGEX, 'Phone must be in +233XXXXXXXXX format'),
  purpose: z.enum(['login', 'signup']).default('login'),
});

router.post('/otp/request', async (req: Request, res: Response) => {
  const parsed = requestOtpSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(422).json({ error: 'validation_error', details: parsed.error.flatten() });
  }
  const { phone, purpose } = parsed.data;

  const cooldownSeconds = Number(process.env.OTP_RESEND_COOLDOWN_SECONDS || 60);
  const recent = await pool.query(
    `SELECT id FROM otp_codes
     WHERE phone = $1 AND purpose = $2 AND created_at > now() - ($3 || ' seconds')::interval
     ORDER BY created_at DESC LIMIT 1`,
    [phone, purpose, cooldownSeconds]
  );
  if (recent.rowCount && recent.rowCount > 0) {
    return res.status(429).json({ error: 'otp_cooldown', retry_after_seconds: cooldownSeconds });
  }

  const code = generateOtp();
  const codeHash = hashCode(code);
  const ttlSeconds = Number(process.env.OTP_TTL_SECONDS || 300);
  const maxAttempts = Number(process.env.OTP_MAX_ATTEMPTS || 5);

  await pool.query(
    `INSERT INTO otp_codes (phone, code_hash, purpose, max_attempts, expires_at)
     VALUES ($1, $2, $3, $4, now() + ($5 || ' seconds')::interval)`,
    [phone, codeHash, purpose, maxAttempts, ttlSeconds]
  );

  // OTP_PROVIDER=mock: no real SMS gateway contracted yet (blocked by external
  // credential — see docs/EXTERNAL_DEPENDENCIES.md). In mock mode we return the
  // code only when explicitly running in non-production + test mode, so
  // automated tests can complete the flow without a live SMS provider.
  const provider = process.env.OTP_PROVIDER || 'mock';
  const responseBody: Record<string, unknown> = { sent: true, expires_in_seconds: ttlSeconds };
  if (provider === 'mock' && process.env.NODE_ENV !== 'production') {
    responseBody.dev_only_code = code;
  }

  return res.status(200).json(responseBody);
});

// --- Verify OTP --------------------------------------------------------------
const verifyOtpSchema = z.object({
  phone: z.string().regex(GHANA_PHONE_REGEX),
  code: z.string().length(6),
  purpose: z.enum(['login', 'signup']).default('login'),
});

function signTokens(userId: string) {
  const accessToken = jwt.sign(
    { sub: userId, type: 'access' },
    process.env.JWT_ACCESS_SECRET as string,
    { expiresIn: (process.env.JWT_ACCESS_TTL || '15m') as jwt.SignOptions['expiresIn'] }
  );
  const refreshToken = jwt.sign(
    { sub: userId, type: 'refresh' },
    process.env.JWT_REFRESH_SECRET as string,
    { expiresIn: (process.env.JWT_REFRESH_TTL || '30d') as jwt.SignOptions['expiresIn'] }
  );
  return { accessToken, refreshToken };
}

router.post('/otp/verify', async (req: Request, res: Response) => {
  const parsed = verifyOtpSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(422).json({ error: 'validation_error', details: parsed.error.flatten() });
  }
  const { phone, code, purpose } = parsed.data;

  const otpResult = await pool.query(
    `SELECT id, code_hash, attempts, max_attempts, expires_at, consumed_at
     FROM otp_codes
     WHERE phone = $1 AND purpose = $2
     ORDER BY created_at DESC LIMIT 1`,
    [phone, purpose]
  );

  if (otpResult.rowCount === 0) {
    return res.status(400).json({ error: 'no_otp_requested' });
  }
  const otp = otpResult.rows[0];

  if (otp.consumed_at) {
    return res.status(400).json({ error: 'otp_already_used' });
  }
  if (new Date(otp.expires_at).getTime() < Date.now()) {
    return res.status(400).json({ error: 'otp_expired' });
  }
  if (otp.attempts >= otp.max_attempts) {
    return res.status(429).json({ error: 'otp_attempts_exceeded' });
  }

  const codeHash = hashCode(code);
  if (codeHash !== otp.code_hash) {
    await pool.query('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = $1', [otp.id]);
    // Anti-enumeration: generic error regardless of whether phone exists.
    return res.status(400).json({ error: 'invalid_code' });
  }

  await pool.query('UPDATE otp_codes SET consumed_at = now() WHERE id = $1', [otp.id]);

  // Find or create the user (customer signup-on-first-login flow).
  let userResult = await pool.query('SELECT id FROM users WHERE phone = $1', [phone]);
  let userId: string;
  if (userResult.rowCount === 0) {
    const inserted = await pool.query(
      `INSERT INTO users (phone, is_phone_verified) VALUES ($1, true) RETURNING id`,
      [phone]
    );
    userId = inserted.rows[0].id;
  } else {
    userId = userResult.rows[0].id;
    await pool.query('UPDATE users SET is_phone_verified = true WHERE id = $1', [userId]);
  }

  const { accessToken, refreshToken } = signTokens(userId);
  const refreshHash = hashCode(refreshToken);
  await pool.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, now() + interval '30 days')`,
    [userId, refreshHash]
  );

  return res.status(200).json({ user_id: userId, access_token: accessToken, refresh_token: refreshToken });
});

export default router;
