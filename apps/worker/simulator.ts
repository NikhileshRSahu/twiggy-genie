export const FLOW = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
// State and due time live in PostgreSQL, so restarts and extra workers do not skip or double steps.
export const tick = (store: any, intervalMs: number, now = new Date()) => store.advanceOrders(FLOW, now, intervalMs);
