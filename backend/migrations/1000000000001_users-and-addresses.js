exports.up = (pgm) => {
  pgm.createTable('users', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    phone: { type: 'varchar(16)', notNull: true, unique: true }, // E.164, +233...
    full_name: { type: 'varchar(120)' },
    email: { type: 'varchar(160)' },
    is_phone_verified: { type: 'boolean', notNull: true, default: false },
    marketing_consent: { type: 'boolean', notNull: true, default: false },
    terms_version_accepted: { type: 'varchar(20)' },
    privacy_version_accepted: { type: 'varchar(20)' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    deleted_at: { type: 'timestamptz' },
  });

  // Staff/admin role assignments — separate from customer identity.
  // A user can hold zero or more admin roles, each optionally scoped to a store.
  pgm.createTable('user_roles', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    user_id: { type: 'uuid', notNull: true, references: 'users', onDelete: 'cascade' },
    role: { type: 'user_role', notNull: true },
    store_id: { type: 'uuid' }, // nullable; FK added after stores table exists
    granted_by: { type: 'uuid', references: 'users' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('user_roles', 'user_roles_unique', {
    unique: ['user_id', 'role', 'store_id'],
  });

  pgm.createTable('otp_codes', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    phone: { type: 'varchar(16)', notNull: true },
    code_hash: { type: 'text', notNull: true },
    purpose: { type: 'varchar(30)', notNull: true, default: 'login' },
    attempts: { type: 'int', notNull: true, default: 0 },
    max_attempts: { type: 'int', notNull: true, default: 5 },
    expires_at: { type: 'timestamptz', notNull: true },
    consumed_at: { type: 'timestamptz' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('otp_codes', ['phone', 'purpose']);

  pgm.createTable('refresh_tokens', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    user_id: { type: 'uuid', notNull: true, references: 'users', onDelete: 'cascade' },
    token_hash: { type: 'text', notNull: true },
    device_label: { type: 'varchar(120)' },
    expires_at: { type: 'timestamptz', notNull: true },
    revoked_at: { type: 'timestamptz' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('refresh_tokens', 'user_id');

  pgm.createTable('addresses', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    user_id: { type: 'uuid', notNull: true, references: 'users', onDelete: 'cascade' },
    label: { type: 'varchar(40)' }, // Home, Work, etc.
    recipient_name: { type: 'varchar(120)' },
    recipient_phone: { type: 'varchar(16)' },
    region: { type: 'varchar(80)' },
    city: { type: 'varchar(80)' },
    landmark: { type: 'text' },
    ghanapost_gps: { type: 'varchar(20)' }, // e.g. GA-183-9052
    geom: { type: 'geometry(Point, 4326)', notNull: true },
    address_confidence: { type: 'varchar(20)', notNull: true, default: 'manual_pin' }, // gps_code | manual_pin | landmark_only
    is_default: { type: 'boolean', notNull: true, default: false },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('addresses', 'user_id');
  pgm.sql('CREATE INDEX addresses_geom_gix ON addresses USING GIST (geom);');

  // Audit log — append-only, used by admin portal for every mutating action.
  pgm.createTable('audit_logs', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    actor_user_id: { type: 'uuid', references: 'users' },
    actor_role: { type: 'varchar(40)' },
    action: { type: 'varchar(80)', notNull: true },
    entity_type: { type: 'varchar(60)', notNull: true },
    entity_id: { type: 'varchar(80)' },
    before_value: { type: 'jsonb' },
    after_value: { type: 'jsonb' },
    reason: { type: 'text' },
    ip_address: { type: 'varchar(64)' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('audit_logs', ['entity_type', 'entity_id']);
  pgm.createIndex('audit_logs', 'created_at');
};

exports.down = (pgm) => {
  pgm.dropTable('audit_logs');
  pgm.dropTable('addresses');
  pgm.dropTable('refresh_tokens');
  pgm.dropTable('otp_codes');
  pgm.dropTable('user_roles');
  pgm.dropTable('users');
};
