CREATE TABLE IF NOT EXISTS inventory (
  sku VARCHAR(64) NOT NULL,
  size VARCHAR(32) NOT NULL,
  qty_on_hand integer NOT NULL DEFAULT 0 CHECK (qty_on_hand >= 0),
  qty_reserved integer NOT NULL DEFAULT 0,
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CHECK (qty_reserved BETWEEN 0 AND qty_on_hand),
  PRIMARY KEY(sku, size)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE IF NOT EXISTS shop_orders (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_no VARCHAR(32) UNIQUE NOT NULL,
  idempotency_key VARBINARY(512) UNIQUE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'noua' CHECK (status IN ('noua', 'in_procesare', 'expediata', 'anulata')),
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE IF NOT EXISTS shop_order_lines (
  order_id BIGINT UNSIGNED NOT NULL,
  sku VARCHAR(64) NOT NULL,
  size VARCHAR(32) NOT NULL,
  quantity integer NOT NULL CHECK(quantity > 0),
  PRIMARY KEY(order_id,sku,size),
  FOREIGN KEY (order_id) REFERENCES shop_orders(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE IF NOT EXISTS stock_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_type VARCHAR(32) NOT NULL,
  sku VARCHAR(64) NOT NULL,
  size VARCHAR(32) NOT NULL,
  quantity integer NOT NULL CHECK(quantity > 0),
  order_id BIGINT UNSIGNED,
  note VARCHAR(500) NOT NULL DEFAULT '',
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY (order_id) REFERENCES shop_orders(id),
  KEY stock_events_order_id_idx (order_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
