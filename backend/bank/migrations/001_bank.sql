CREATE TABLE IF NOT EXISTS accounts (
 owner_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 balance_cents INT UNSIGNED NOT NULL,
 created_at BIGINT UNSIGNED NOT NULL
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS ledger (
 id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 owner_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 operation_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 kind ENUM('INITIAL','ISSUANCE') NOT NULL,
 amount_cents INT NOT NULL,
 created_at BIGINT UNSIGNED NOT NULL,
 UNIQUE(owner_id,kind,operation_key),
 FOREIGN KEY(owner_id) REFERENCES accounts(owner_id),
 CHECK((kind='INITIAL' AND amount_cents=200000 AND operation_key=owner_id) OR (kind='ISSUANCE' AND amount_cents<0))
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS issuance_requests (
 owner_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 request_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 payload_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 status ENUM('PENDING','SUCCESS','REJECTED') NOT NULL,
 response_json JSON NULL,
 PRIMARY KEY(owner_id,request_key)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS tickets (
 id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 owner_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 value_cents INT UNSIGNED NOT NULL,
 expires_at BIGINT UNSIGNED NOT NULL,
 signed_json JSON NOT NULL,
 state ENUM('AVAILABLE','REDEEMED') NOT NULL DEFAULT 'AVAILABLE',
 FOREIGN KEY(owner_id) REFERENCES accounts(owner_id),
 CHECK(value_cents IN (5000,10000,20000,50000)),
 INDEX owner_tickets(owner_id,id)
) ENGINE=InnoDB;
