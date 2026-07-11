export type OrderStatus =
  | 'created'
  | 'awaiting_payment'
  | 'confirmed'
  | 'allocated'
  | 'picking'
  | 'substitution_required'
  | 'packed'
  | 'rider_assignment'
  | 'picked_up'
  | 'en_route'
  | 'arrived'
  | 'delivered'
  | 'partially_fulfilled'
  | 'cancelled'
  | 'failed'
  | 'returned'
  | 'refunded';

// Defines the ONLY legal transitions. Anything not listed here is rejected
// server-side, regardless of what an admin/picker/rider client requests.
const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  created: ['awaiting_payment', 'confirmed', 'cancelled', 'failed'],
  awaiting_payment: ['confirmed', 'failed', 'cancelled'],
  confirmed: ['allocated', 'cancelled'],
  allocated: ['picking', 'cancelled'],
  picking: ['substitution_required', 'packed', 'cancelled'],
  substitution_required: ['picking', 'packed', 'cancelled'],
  packed: ['rider_assignment', 'cancelled'],
  rider_assignment: ['picked_up', 'cancelled'],
  picked_up: ['en_route', 'cancelled'],
  en_route: ['arrived', 'failed'],
  arrived: ['delivered', 'failed', 'partially_fulfilled'],
  delivered: ['returned'],
  partially_fulfilled: ['returned', 'refunded'],
  cancelled: ['refunded'],
  failed: ['refunded', 'cancelled'],
  returned: ['refunded'],
  refunded: [],
};

export class InvalidOrderTransitionError extends Error {
  constructor(from: OrderStatus, to: OrderStatus) {
    super(`Illegal order transition: ${from} -> ${to}`);
    this.name = 'InvalidOrderTransitionError';
  }
}

export function assertValidTransition(from: OrderStatus, to: OrderStatus): void {
  const allowed = ALLOWED_TRANSITIONS[from] || [];
  if (!allowed.includes(to)) {
    throw new InvalidOrderTransitionError(from, to);
  }
}
