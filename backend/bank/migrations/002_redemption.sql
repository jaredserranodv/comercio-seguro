CREATE TABLE IF NOT EXISTS redemptions (
 payment_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 intent_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 owner_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 authorization_json JSON NOT NULL,
 status ENUM('PENDING','REDEEMED','REJECTED','CANCELLED','COMPENSATED') NOT NULL,
 reason VARCHAR(80) NULL,
 created_at BIGINT UNSIGNED NOT NULL
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS compensation_ledger (
 payment_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 owner_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 amount_cents INT UNSIGNED NOT NULL,
 created_at BIGINT UNSIGNED NOT NULL,
 FOREIGN KEY(payment_id) REFERENCES redemptions(payment_id),
 FOREIGN KEY(owner_id) REFERENCES accounts(owner_id),
 CHECK(amount_cents>0)
) ENGINE=InnoDB;
