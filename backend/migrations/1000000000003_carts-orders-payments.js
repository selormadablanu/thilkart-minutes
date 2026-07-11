exports.up = (pgm) => {
  pgm.createTable('carts', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    user_id: { type: 'uuid', references: 'users', onDelete: 'cascade' },
    store_id: { type: 'uuid', references: 'stores', onDelete: 'set null' },
    address_id: { type: 'uuid', references: 'addresses', onDelete: 'set null' },
    status: { type: 'varchar(20)', notNull: true, default: 'active' }, // active | converted | abandoned
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('carts', 'user_id');

  pgm.createTable('cart_items', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    cart_id: { type: 'uuid', notNull: true, references: 'carts', onDelete: 'cascade' },
    product_id: { type: 'uuid', notNull: true, references: 'products', onDelete: 'cascade' },
    quantity: { type: 'int', notNull: true },
    unit_price_pesewas: { type: 'bigint', notNull: true }, // snapshot at add-to-cart time
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('cart_items', 'cart_items_unique', { unique: ['cart_id', 'product_id'] });
  pgm.addConstraint('cart_items', 'cart_items_qty_positive', { check: 'quantity > 0' });

  pgm.createTable('orders', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    order_number: { type: 'varchar(20)', notNull: true, unique: true },
    user_id: { type: 'uuid', notNull: true, references: 'users' },
    store_id: { type: 'uuid', notNull: true, references: 'stores' },
    address_id: { type: 'uuid', notNull: true, references: 'addresses' },
    status: { type: 'order_status', notNull: true, default: 'created' },
    subtotal_pesewas: { type: 'bigint', notNull: true },
    delivery_fee_pesewas: { type: 'bigint', notNull: true, default: 0 },
    discount_pesewas: { type: 'bigint', notNull: true, default: 0 },
    tax_pesewas: { type: 'bigint', notNull: true, default: 0 }, // VAT+NHIL+GETFund where applicable, per line
    total_pesewas: { type: 'bigint', notNull: true },
    payment_method: { type: 'varchar(20)', notNull: true }, // momo | card | cod
    substitution_preference: { type: 'varchar(20)', notNull: true, default: 'contact_me' }, // contact_me | allow_substitute | refund_missing
    idempotency_key: { type: 'varchar(80)', notNull: true, unique: true },
    placed_at: { type: 'timestamptz' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('orders', ['store_id', 'status']);
  pgm.createIndex('orders', 'user_id');

  pgm.createTable('order_items', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    order_id: { type: 'uuid', notNull: true, references: 'orders', onDelete: 'cascade' },
    product_id: { type: 'uuid', notNull: true, references: 'products' },
    quantity: { type: 'int', notNull: true },
    unit_price_pesewas: { type: 'bigint', notNull: true },
    status: { type: 'order_item_status', notNull: true, default: 'confirmed' },
    substituted_with_product_id: { type: 'uuid', references: 'products' },
  });
  pgm.createIndex('order_items', 'order_id');

  // Append-only order status history — the authoritative event log for the state machine.
  pgm.createTable('order_events', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    order_id: { type: 'uuid', notNull: true, references: 'orders', onDelete: 'cascade' },
    from_status: { type: 'order_status' },
    to_status: { type: 'order_status', notNull: true },
    actor_user_id: { type: 'uuid', references: 'users' },
    note: { type: 'text' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('order_events', 'order_id');

  pgm.createTable('payments', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    order_id: { type: 'uuid', notNull: true, references: 'orders', onDelete: 'cascade' },
    provider: { type: 'varchar(30)', notNull: true, default: 'mock' }, // mock | paystack_gh
    provider_reference: { type: 'varchar(120)' },
    amount_pesewas: { type: 'bigint', notNull: true },
    status: { type: 'payment_status', notNull: true, default: 'pending' },
    idempotency_key: { type: 'varchar(80)', notNull: true, unique: true },
    raw_webhook_payload: { type: 'jsonb' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('payments', 'order_id');

  // Deduplicate webhook deliveries by provider event id.
  pgm.createTable('webhook_events', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    provider: { type: 'varchar(30)', notNull: true },
    provider_event_id: { type: 'varchar(150)', notNull: true },
    payload: { type: 'jsonb', notNull: true },
    processed_at: { type: 'timestamptz' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('webhook_events', 'webhook_events_unique', {
    unique: ['provider', 'provider_event_id'],
  });
};

exports.down = (pgm) => {
  pgm.dropTable('webhook_events');
  pgm.dropTable('payments');
  pgm.dropTable('order_events');
  pgm.dropTable('order_items');
  pgm.dropTable('orders');
  pgm.dropTable('cart_items');
  pgm.dropTable('carts');
};
