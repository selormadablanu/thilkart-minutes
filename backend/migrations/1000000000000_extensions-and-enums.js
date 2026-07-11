exports.up = (pgm) => {
  pgm.createExtension('pgcrypto', { ifNotExists: true });
  pgm.createExtension('postgis', { ifNotExists: true });

  pgm.createType('user_role', [
    'customer',
    'super_admin',
    'ops_admin',
    'store_manager',
    'inventory_manager',
    'catalogue_manager',
    'promotion_manager',
    'support_agent',
    'finance',
    'picker',
    'rider_manager',
    'analyst',
    'auditor',
  ]);

  pgm.createType('order_status', [
    'created',
    'awaiting_payment',
    'confirmed',
    'allocated',
    'picking',
    'substitution_required',
    'packed',
    'rider_assignment',
    'picked_up',
    'en_route',
    'arrived',
    'delivered',
    'partially_fulfilled',
    'cancelled',
    'failed',
    'returned',
    'refunded',
  ]);

  pgm.createType('order_item_status', [
    'confirmed',
    'substituted',
    'unavailable',
    'refunded',
    'cancelled',
    'returned',
    'replaced',
    'adjusted',
  ]);

  pgm.createType('payment_status', [
    'pending',
    'authorized',
    'captured',
    'failed',
    'expired',
    'reversed',
    'refunded',
    'partially_refunded',
  ]);
};

exports.down = (pgm) => {
  pgm.dropType('payment_status');
  pgm.dropType('order_item_status');
  pgm.dropType('order_status');
  pgm.dropType('user_role');
  pgm.dropExtension('postgis');
  pgm.dropExtension('pgcrypto');
};
