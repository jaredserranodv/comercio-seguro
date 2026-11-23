CREATE TABLE IF NOT EXISTS products (
 id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 name VARCHAR(100) NOT NULL,
 description VARCHAR(1000) NOT NULL,
 price_cents INT UNSIGNED NOT NULL,
 stock INT UNSIGNED NOT NULL,
 active BOOLEAN NOT NULL DEFAULT TRUE,
 created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 CONSTRAINT price_ticket_multiple CHECK (price_cents > 0 AND MOD(price_cents,5000)=0),
 INDEX visible_products(active,id)
) ENGINE=InnoDB;

INSERT INTO products(id,name,description,price_cents,stock) VALUES
('11111111-1111-4111-8111-111111111111','Teclado','Teclado de ejemplo para la tienda ficticia',50000,10),
('22222222-2222-4222-8222-222222222222','Mouse','Mouse de ejemplo para la tienda ficticia',20000,15),
('33333333-3333-4333-8333-333333333333','Audífonos','Audífonos de ejemplo para la tienda ficticia',35000,5)
ON DUPLICATE KEY UPDATE id=products.id;
