exports.up = (pgm) => {
  pgm.createTable('stores', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    name: { type: 'varchar(120)', notNull: true },
    region: { type: 'varchar(80)', notNull: true },
    city: { type: 'varchar(80)', notNull: true },
    geom: { type: 'geometry(Point, 4326)', notNull: true },
    service_radius_m: { type: 'int', notNull: true, default: 3000 },
    opens_at: { type: 'time', notNull: true, default: '07:00' },
    closes_at: { type: 'time', notNull: true, default: '22:00' },
    is_active: { type: 'boolean', notNull: true, default: true },
    is_paused: { type: 'boolean', notNull: true, default: false }, // temporarily paused (capacity/demand)
    max_concurrent_orders: { type: 'int', notNull: true, default: 40 },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.sql('CREATE INDEX stores_geom_gix ON stores USING GIST (geom);');

  // Now that stores exists, wire the FK left dangling in user_roles.
  pgm.addConstraint('user_roles', 'user_roles_store_fk', {
    foreignKeys: {
      columns: 'store_id',
      references: 'stores(id)',
      onDelete: 'cascade',
    },
  });

  pgm.createTable('categories', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    parent_id: { type: 'uuid', references: 'categories', onDelete: 'set null' },
    name: { type: 'varchar(100)', notNull: true },
    slug: { type: 'varchar(120)', notNull: true, unique: true },
    sort_order: { type: 'int', notNull: true, default: 0 },
    is_active: { type: 'boolean', notNull: true, default: true },
  });

  pgm.createTable('brands', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    name: { type: 'varchar(100)', notNull: true, unique: true },
    is_local_ghanaian: { type: 'boolean', notNull: true, default: false },
  });

  pgm.createTable('products', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    category_id: { type: 'uuid', references: 'categories', onDelete: 'set null' },
    brand_id: { type: 'uuid', references: 'brands', onDelete: 'set null' },
    name: { type: 'varchar(160)', notNull: true },
    slug: { type: 'varchar(180)', notNull: true, unique: true },
    description: { type: 'text' },
    pack_size: { type: 'varchar(40)' }, // e.g. "500g", "1L"
    unit: { type: 'varchar(20)' },
    country_of_origin: { type: 'varchar(80)' },
    manufacturer: { type: 'varchar(120)' },
    is_restricted: { type: 'boolean', notNull: true, default: false }, // alcohol/tobacco/rx — disabled by default
    is_active: { type: 'boolean', notNull: true, default: true },
    is_seed_data: { type: 'boolean', notNull: true, default: true }, // flags sample vs real catalogue
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('products', 'category_id');

  // Prices stored in pesewas (integer, GHS minor unit) — never floats.
  pgm.createTable('product_prices', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    product_id: { type: 'uuid', notNull: true, references: 'products', onDelete: 'cascade' },
    store_id: { type: 'uuid', notNull: true, references: 'stores', onDelete: 'cascade' },
    list_price_pesewas: { type: 'bigint', notNull: true },
    selling_price_pesewas: { type: 'bigint', notNull: true },
    effective_from: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    effective_to: { type: 'timestamptz' },
  });
  pgm.createIndex('product_prices', ['product_id', 'store_id']);

  pgm.createTable('inventory', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    product_id: { type: 'uuid', notNull: true, references: 'products', onDelete: 'cascade' },
    store_id: { type: 'uuid', notNull: true, references: 'stores', onDelete: 'cascade' },
    quantity_on_hand: { type: 'int', notNull: true, default: 0 },
    quantity_reserved: { type: 'int', notNull: true, default: 0 },
    reorder_threshold: { type: 'int', notNull: true, default: 5 },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('inventory', 'inventory_product_store_unique', {
    unique: ['product_id', 'store_id'],
  });
  pgm.addConstraint('inventory', 'inventory_nonnegative', {
    check: 'quantity_on_hand >= 0 AND quantity_reserved >= 0 AND quantity_reserved <= quantity_on_hand',
  });
};

exports.down = (pgm) => {
  pgm.dropTable('inventory');
  pgm.dropTable('product_prices');
  pgm.dropTable('products');
  pgm.dropTable('brands');
  pgm.dropTable('categories');
  pgm.dropConstraint('user_roles', 'user_roles_store_fk');
  pgm.dropTable('stores');
};
