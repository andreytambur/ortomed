SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS warehouse_locations (
 code VARCHAR(32) PRIMARY KEY CHECK (REGEXP_LIKE(code, '^[A-Z0-9_]{2,32}$', 'c')),
 label VARCHAR(120) NOT NULL CHECK(CHAR_LENGTH(TRIM(label)) BETWEEN 2 AND 120),
 kind VARCHAR(16) NOT NULL CHECK (kind IN ('central','branch','partner')),
 created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
INSERT INTO warehouse_locations(code,label,kind)
 VALUES('CENTRAL','ORTOMED Bălți — Depozit central','central')
 ON DUPLICATE KEY UPDATE code=warehouse_locations.code;
CREATE TABLE IF NOT EXISTS warehouse_balances (
 location_code VARCHAR(32) NOT NULL,
 sku VARCHAR(64) NOT NULL,
 size VARCHAR(32) NOT NULL,
 side VARCHAR(16) NOT NULL CHECK(side IN ('STANG','DREPT','UNIVERSAL','NESPECIFICAT')),
 on_hand integer NOT NULL DEFAULT 0 CHECK(on_hand>=0),
 reserved integer NOT NULL DEFAULT 0,
 updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CHECK (reserved BETWEEN 0 AND on_hand),
 PRIMARY KEY(location_code,sku,size,side),
  FOREIGN KEY (location_code) REFERENCES warehouse_locations(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE IF NOT EXISTS warehouse_documents (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 number VARCHAR(32) UNIQUE NOT NULL,
 operation VARCHAR(16) NOT NULL CHECK(operation IN ('receipt','transfer','return','sale')),
 status VARCHAR(20) NOT NULL CHECK(status IN ('completed','in_transit','received')),
 source_code VARCHAR(32),
 destination_code VARCHAR(32),
 idempotency_key VARBINARY(512) UNIQUE NOT NULL,
 request_fingerprint VARCHAR(64) NOT NULL,
 note VARCHAR(500) NOT NULL DEFAULT '',
 created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 received_at TIMESTAMP(3),
 CHECK (NOT (source_code <=> destination_code)),
 CHECK (
  (operation='receipt' AND source_code IS NULL AND destination_code IS NOT NULL) OR
  (operation='sale' AND source_code IS NOT NULL AND destination_code IS NULL) OR
  (operation IN ('transfer','return') AND source_code IS NOT NULL AND destination_code IS NOT NULL)
 ),
  FOREIGN KEY (source_code) REFERENCES warehouse_locations(code),
  FOREIGN KEY (destination_code) REFERENCES warehouse_locations(code),
  KEY warehouse_documents_status_idx (status,id DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE IF NOT EXISTS warehouse_document_lines (
 document_id BIGINT UNSIGNED NOT NULL,
 sku VARCHAR(64) NOT NULL,
 size VARCHAR(32) NOT NULL,
 side VARCHAR(16) NOT NULL,
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 10000),
 PRIMARY KEY(document_id,sku,size,side),
  FOREIGN KEY (document_id) REFERENCES warehouse_documents(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE IF NOT EXISTS warehouse_movements (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 document_id BIGINT UNSIGNED NOT NULL,
 location_code VARCHAR(32) NOT NULL,
 sku VARCHAR(64) NOT NULL,
 size VARCHAR(32) NOT NULL,
 side VARCHAR(16) NOT NULL,
 delta integer NOT NULL CHECK(delta<>0),
 reason VARCHAR(16) NOT NULL CHECK(reason IN ('receipt','dispatch','arrival','sale')),
 created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE(document_id,location_code,sku,size,side,reason),
  FOREIGN KEY (document_id) REFERENCES warehouse_documents(id),
  FOREIGN KEY (location_code) REFERENCES warehouse_locations(code),
  KEY warehouse_movements_location_idx (location_code,created_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
