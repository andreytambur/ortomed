CREATE TABLE IF NOT EXISTS product_categories (
  id VARCHAR(64) PRIMARY KEY,
  image_url VARCHAR(2048)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS category_translations (
  category_id VARCHAR(64) NOT NULL,
  locale ENUM('ro','ru') NOT NULL,
  name VARCHAR(255) NOT NULL,
  PRIMARY KEY (category_id, locale),
  FOREIGN KEY (category_id) REFERENCES product_categories(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS products (
  sku VARCHAR(64) PRIMARY KEY,
  category_id VARCHAR(64) NOT NULL,
  retail_price DECIMAL(13,2) NOT NULL CHECK (retail_price >= 0),
  cost DECIMAL(13,2) NOT NULL CHECK (cost >= 0),
  discount_percent DECIMAL(5,2) NOT NULL DEFAULT 0 CHECK (discount_percent BETWEEN 0 AND 100),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  image_url VARCHAR(2048),
  FOREIGN KEY (category_id) REFERENCES product_categories(id),
  KEY catalog_category_active (category_id, active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS product_translations (
  sku VARCHAR(64) NOT NULL,
  locale ENUM('ro','ru') NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  specifications TEXT,
  PRIMARY KEY (sku, locale),
  FOREIGN KEY (sku) REFERENCES products(sku)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS product_variants (
  sku VARCHAR(64) NOT NULL,
  size VARCHAR(32) NOT NULL,
  side VARCHAR(16) NOT NULL CHECK (side IN ('STANG','DREPT','UNIVERSAL','NESPECIFICAT')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (sku, size, side),
  FOREIGN KEY (sku) REFERENCES products(sku)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS customers (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kind ENUM('b2c','b2b') NOT NULL,
  name VARCHAR(255) NOT NULL,
  company_name VARCHAR(255),
  idno VARCHAR(32) UNIQUE,
  email VARCHAR(254),
  phone VARCHAR(32),
  city VARCHAR(120),
  address VARCHAR(500),
  notes TEXT,
  status ENUM('active','blocked','archived') NOT NULL DEFAULT 'active',
  block_reason VARCHAR(500),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY customer_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS partners (
  customer_id BIGINT UNSIGNED PRIMARY KEY,
  location_code VARCHAR(32) UNIQUE,
  discount_percent DECIMAL(5,2) NOT NULL DEFAULT 0 CHECK (discount_percent BETWEEN 0 AND 100),
  status ENUM('active','paused') NOT NULL DEFAULT 'active',
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  FOREIGN KEY (location_code) REFERENCES warehouse_locations(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS employees (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(254) COLLATE utf8mb4_0900_ai_ci NOT NULL UNIQUE,
  role ENUM('admin','sales','branch') NOT NULL,
  status ENUM('active','blocked','archived') NOT NULL DEFAULT 'active',
  location_code VARCHAR(32),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY (location_code) REFERENCES warehouse_locations(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS branch_profiles (
  location_code VARCHAR(32) PRIMARY KEY,
  city VARCHAR(120) NOT NULL,
  address VARCHAR(500) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  FOREIGN KEY (location_code) REFERENCES warehouse_locations(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS order_details (
  order_id BIGINT UNSIGNED PRIMARY KEY,
  customer_id BIGINT UNSIGNED,
  assignee_id BIGINT UNSIGNED,
  fulfillment_location VARCHAR(32),
  buyer_snapshot JSON NOT NULL,
  delivery_method ENUM('address','pickup','courier') NOT NULL,
  payment_method ENUM('card','cod','bank','store') NOT NULL,
  payment_state ENUM('pending','paid','refunded') NOT NULL DEFAULT 'pending',
  contact_status ENUM('pending','attempted','contacted','unreachable') NOT NULL DEFAULT 'pending',
  contact_updated_at DATETIME(3),
  stock_checked_at DATETIME(3),
  internal_note TEXT,
  cancellation_reason VARCHAR(500),
  fulfilment_status ENUM('assigned','preparing','delivered'),
  delivered_at DATETIME(3),
  archived_at DATETIME(3),
  FOREIGN KEY (order_id) REFERENCES shop_orders(id),
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  FOREIGN KEY (assignee_id) REFERENCES employees(id),
  FOREIGN KEY (fulfillment_location) REFERENCES warehouse_locations(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS order_variant_lines (
  order_id BIGINT UNSIGNED NOT NULL,
  sku VARCHAR(64) NOT NULL,
  size VARCHAR(32) NOT NULL,
  side VARCHAR(16) NOT NULL,
  quantity INT NOT NULL CHECK (quantity > 0),
  unit_price DECIMAL(13,2) NOT NULL CHECK (unit_price >= 0),
  product_name VARCHAR(255) NOT NULL,
  PRIMARY KEY (order_id, sku, size, side),
  FOREIGN KEY (order_id) REFERENCES order_details(order_id),
  FOREIGN KEY (sku, size, side) REFERENCES product_variants(sku, size, side)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS cash_shifts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  location_code VARCHAR(32) NOT NULL,
  opened_by BIGINT UNSIGNED NOT NULL,
  opened_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  opening_cash DECIMAL(13,2) NOT NULL CHECK (opening_cash >= 0),
  closed_by BIGINT UNSIGNED,
  closed_at DATETIME(3),
  counted_cash DECIMAL(13,2) CHECK (counted_cash >= 0),
  closing_note VARCHAR(500),
  open_location VARCHAR(32) GENERATED ALWAYS AS (IF(closed_at IS NULL, location_code, NULL)) STORED UNIQUE,
  FOREIGN KEY (location_code) REFERENCES warehouse_locations(code),
  FOREIGN KEY (opened_by) REFERENCES employees(id),
  FOREIGN KEY (closed_by) REFERENCES employees(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS medical_collaborators (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  institution VARCHAR(255),
  specialty VARCHAR(150),
  email VARCHAR(254),
  phone VARCHAR(32),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS medical_referrals (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(64) NOT NULL UNIQUE,
  collaborator_id BIGINT UNSIGNED NOT NULL,
  sku VARCHAR(64),
  issued_at DATETIME(3) NOT NULL,
  cancelled_at DATETIME(3),
  FOREIGN KEY (collaborator_id) REFERENCES medical_collaborators(id),
  FOREIGN KEY (sku) REFERENCES products(sku)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS medical_rates (
  collaborator_id BIGINT UNSIGNED NOT NULL,
  effective_from DATE NOT NULL,
  rate_percent DECIMAL(5,2) NOT NULL CHECK (rate_percent BETWEEN 0 AND 100),
  created_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (collaborator_id, effective_from),
  FOREIGN KEY (collaborator_id) REFERENCES medical_collaborators(id),
  FOREIGN KEY (created_by) REFERENCES employees(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS branch_receipts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  receipt_no VARCHAR(64) NOT NULL UNIQUE,
  shift_id BIGINT UNSIGNED NOT NULL,
  employee_id BIGINT UNSIGNED NOT NULL,
  collaborator_id BIGINT UNSIGNED,
  referral_id BIGINT UNSIGNED,
  stock_document_id BIGINT UNSIGNED NOT NULL UNIQUE,
  return_of BIGINT UNSIGNED,
  payment_method ENUM('cash','card','transfer') NOT NULL,
  note VARCHAR(500),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY (shift_id) REFERENCES cash_shifts(id),
  FOREIGN KEY (employee_id) REFERENCES employees(id),
  FOREIGN KEY (collaborator_id) REFERENCES medical_collaborators(id),
  FOREIGN KEY (referral_id) REFERENCES medical_referrals(id),
  FOREIGN KEY (stock_document_id) REFERENCES warehouse_documents(id),
  FOREIGN KEY (return_of) REFERENCES branch_receipts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS branch_receipt_lines (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  receipt_id BIGINT UNSIGNED NOT NULL,
  sku VARCHAR(64) NOT NULL,
  size VARCHAR(32) NOT NULL,
  side VARCHAR(16) NOT NULL,
  quantity INT NOT NULL CHECK (quantity > 0),
  unit_price DECIMAL(13,2) NOT NULL CHECK (unit_price >= 0),
  rate_percent DECIMAL(5,2) CHECK (rate_percent BETWEEN 0 AND 100),
  gross_variable DECIMAL(13,2) CHECK (gross_variable >= 0),
  return_of_line BIGINT UNSIGNED,
  FOREIGN KEY (receipt_id) REFERENCES branch_receipts(id),
  FOREIGN KEY (sku,size,side) REFERENCES product_variants(sku,size,side),
  FOREIGN KEY (return_of_line) REFERENCES branch_receipt_lines(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS cash_movements (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  shift_id BIGINT UNSIGNED NOT NULL,
  employee_id BIGINT UNSIGNED NOT NULL,
  refund_receipt_id BIGINT UNSIGNED UNIQUE,
  movement_type ENUM('cash_in','cash_out','refund') NOT NULL,
  payment_method ENUM('cash','card','transfer') NOT NULL,
  amount DECIMAL(13,2) NOT NULL CHECK (amount > 0),
  note VARCHAR(500),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CHECK ((movement_type='refund') = (refund_receipt_id IS NOT NULL)),
  FOREIGN KEY (shift_id) REFERENCES cash_shifts(id),
  FOREIGN KEY (employee_id) REFERENCES employees(id),
  FOREIGN KEY (refund_receipt_id) REFERENCES branch_receipts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS medical_payroll_statements (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  collaborator_id BIGINT UNSIGNED NOT NULL,
  period_start DATE NOT NULL CHECK (DAYOFMONTH(period_start)=1),
  closed_by BIGINT UNSIGNED NOT NULL,
  closed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE (collaborator_id,period_start),
  FOREIGN KEY (collaborator_id) REFERENCES medical_collaborators(id),
  FOREIGN KEY (closed_by) REFERENCES employees(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS medical_payroll_lines (
  statement_id BIGINT UNSIGNED NOT NULL,
  receipt_line_id BIGINT UNSIGNED NOT NULL UNIQUE,
  gross_variable DECIMAL(13,2) NOT NULL,
  PRIMARY KEY (statement_id,receipt_line_id),
  FOREIGN KEY (statement_id) REFERENCES medical_payroll_statements(id),
  FOREIGN KEY (receipt_line_id) REFERENCES branch_receipt_lines(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS consignment_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  partner_id BIGINT UNSIGNED NOT NULL,
  document_no VARCHAR(64) NOT NULL,
  stock_document_id BIGINT UNSIGNED,
  employee_id BIGINT UNSIGNED NOT NULL,
  event_type ENUM('dispatch','shipment','receipt','sale','return','payment') NOT NULL,
  amount DECIMAL(13,2),
  note VARCHAR(500),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CHECK ((event_type='payment' AND amount IS NOT NULL AND amount > 0 AND stock_document_id IS NULL)
      OR (event_type<>'payment' AND amount IS NULL AND stock_document_id IS NOT NULL)),
  FOREIGN KEY (partner_id) REFERENCES partners(customer_id),
  FOREIGN KEY (stock_document_id) REFERENCES warehouse_documents(id),
  FOREIGN KEY (employee_id) REFERENCES employees(id),
  UNIQUE (stock_document_id,event_type),
  KEY consignment_partner_history (partner_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS consignment_event_lines (
  event_id BIGINT UNSIGNED NOT NULL,
  sku VARCHAR(64) NOT NULL,
  size VARCHAR(32) NOT NULL,
  side VARCHAR(16) NOT NULL,
  quantity INT NOT NULL CHECK (quantity > 0),
  unit_price DECIMAL(13,2) NOT NULL CHECK (unit_price >= 0),
  PRIMARY KEY (event_id,sku,size,side),
  FOREIGN KEY (event_id) REFERENCES consignment_events(id),
  FOREIGN KEY (sku,size,side) REFERENCES product_variants(sku,size,side)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS inventory_counts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  location_code VARCHAR(32) NOT NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  closed_by BIGINT UNSIGNED,
  closed_at DATETIME(3),
  notes TEXT,
  FOREIGN KEY (location_code) REFERENCES warehouse_locations(code),
  FOREIGN KEY (created_by) REFERENCES employees(id),
  FOREIGN KEY (closed_by) REFERENCES employees(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS inventory_count_lines (
  count_id BIGINT UNSIGNED NOT NULL,
  sku VARCHAR(64) NOT NULL,
  size VARCHAR(32) NOT NULL,
  side VARCHAR(16) NOT NULL,
  expected_quantity INT NOT NULL CHECK (expected_quantity >= 0),
  counted_quantity INT CHECK (counted_quantity >= 0),
  PRIMARY KEY (count_id,sku,size,side),
  FOREIGN KEY (count_id) REFERENCES inventory_counts(id),
  FOREIGN KEY (sku,size,side) REFERENCES product_variants(sku,size,side)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS content_entries (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kind ENUM('article','guide','guide_home','banner','banner_settings') NOT NULL,
  slug VARCHAR(150) NOT NULL,
  status ENUM('draft','published') NOT NULL DEFAULT 'draft',
  position INT NOT NULL DEFAULT 0,
  published_at DATETIME(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  settings JSON,
  UNIQUE (kind,slug),
  KEY content_public (kind,status,position,published_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS content_translations (
  entry_id BIGINT UNSIGNED NOT NULL,
  locale ENUM('ro','ru') NOT NULL,
  title VARCHAR(255) NOT NULL,
  body JSON NOT NULL,
  PRIMARY KEY (entry_id,locale),
  FOREIGN KEY (entry_id) REFERENCES content_entries(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS audit_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_id BIGINT UNSIGNED,
  action VARCHAR(64) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id VARCHAR(128) NOT NULL,
  details JSON,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY (employee_id) REFERENCES employees(id),
  KEY audit_entity (entity_type,entity_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  audience ENUM('admin','warehouse','partner') NOT NULL,
  location_code VARCHAR(32),
  partner_id BIGINT UNSIGNED,
  warehouse_document_id BIGINT UNSIGNED,
  order_id BIGINT UNSIGNED,
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CHECK ((audience='admin' AND location_code IS NULL AND partner_id IS NULL)
      OR (audience='warehouse' AND location_code IS NOT NULL AND partner_id IS NULL)
      OR (audience='partner' AND location_code IS NULL AND partner_id IS NOT NULL)),
  FOREIGN KEY (location_code) REFERENCES warehouse_locations(code),
  FOREIGN KEY (partner_id) REFERENCES partners(customer_id),
  FOREIGN KEY (warehouse_document_id) REFERENCES warehouse_documents(id),
  FOREIGN KEY (order_id) REFERENCES shop_orders(id),
  KEY notification_audience (audience,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS notification_reads (
  notification_id BIGINT UNSIGNED NOT NULL,
  customer_id BIGINT UNSIGNED,
  employee_id BIGINT UNSIGNED,
  read_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CHECK ((customer_id IS NULL) <> (employee_id IS NULL)),
  UNIQUE (notification_id,customer_id),
  UNIQUE (notification_id,employee_id),
  FOREIGN KEY (notification_id) REFERENCES notifications(id),
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  FOREIGN KEY (employee_id) REFERENCES employees(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
