CREATE TABLE IF NOT EXISTS payments (
 id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
 owner_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 intent_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 authorization_json JSON NOT NULL,
 status VARCHAR(24) CHARACTER SET ascii NOT NULL,
 cancel_requested BOOLEAN NOT NULL DEFAULT FALSE,
 bank_status VARCHAR(24) CHARACTER SET ascii NULL,
 finalize_outcome VARCHAR(16) CHARACTER SET ascii NULL,
 created_at BIGINT UNSIGNED NOT NULL,
 updated_at BIGINT UNSIGNED NOT NULL,
 INDEX owner_payments(owner_id,id)
) ENGINE=InnoDB;
