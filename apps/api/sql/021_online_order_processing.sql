-- ORTOMED 08.61.2 - online order workflow; run after 015 and 020.
-- Non-destructive: existing orders/items/partner attributions are retained.
BEGIN;
ALTER TABLE om_online_orders DROP CONSTRAINT IF EXISTS om_online_orders_status_check;
ALTER TABLE om_online_orders ADD CONSTRAINT om_online_orders_status_check
 CHECK (status IN ('pending','processing','stock_checked','assigned','ready','shipped','completed','cancelled'));
ALTER TABLE om_online_order_history DROP CONSTRAINT IF EXISTS om_online_order_history_action_check;
ALTER TABLE om_online_order_history ADD CONSTRAINT om_online_order_history_action_check
 CHECK(action IN ('edited','status_changed'));
COMMIT;
