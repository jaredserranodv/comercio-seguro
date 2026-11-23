CREATE TABLE IF NOT EXISTS orders (
 id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 buyer_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 status ENUM('RESERVED','CANCELLED','EXPIRED') NOT NULL,
 total_cents BIGINT UNSIGNED NOT NULL,
 created_at BIGINT UNSIGNED NOT NULL,
 expires_at BIGINT UNSIGNED NOT NULL,
 CONSTRAINT order_total_bound CHECK(total_cents>0 AND total_cents<=100000000),
 INDEX expire_orders(status,expires_at,id),
 INDEX buyer_orders(buyer_id,id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS order_items (
 order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 product_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 name VARCHAR(100) NOT NULL,
 quantity INT UNSIGNED NOT NULL,
 unit_price_cents INT UNSIGNED NOT NULL,
 PRIMARY KEY(order_id,product_id),
 FOREIGN KEY(order_id) REFERENCES orders(id),
 FOREIGN KEY(product_id) REFERENCES products(id),
 CHECK(quantity BETWEEN 1 AND 10)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS order_requests (
 buyer_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 request_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 payload_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 status ENUM('PENDING','SUCCESS','REJECTED') NOT NULL,
 order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
 reason VARCHAR(50) CHARACTER SET ascii NULL,
 PRIMARY KEY(buyer_id,request_key),
 FOREIGN KEY(order_id) REFERENCES orders(id)
) ENGINE=InnoDB;
