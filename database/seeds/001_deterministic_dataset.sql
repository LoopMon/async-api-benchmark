\timing on

\getenv dataset_customers DATASET_CUSTOMERS
\getenv dataset_products DATASET_PRODUCTS
\getenv dataset_orders DATASET_ORDERS
\getenv dataset_items_per_order DATASET_ITEMS_PER_ORDER

\if :{?dataset_customers}
\else
  \set dataset_customers 20000
\endif
\if :{?dataset_products}
\else
  \set dataset_products 10000
\endif
\if :{?dataset_orders}
\else
  \set dataset_orders 1000000
\endif
\if :{?dataset_items_per_order}
\else
  \set dataset_items_per_order 5
\endif

BEGIN;

CREATE TABLE IF NOT EXISTS benchmark_metadata (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

TRUNCATE TABLE order_items, orders, products, customers, benchmark_metadata
    RESTART IDENTITY CASCADE;

INSERT INTO customers (id, name, email, created_at) OVERRIDING SYSTEM VALUE
SELECT
    customer_number,
    'Customer ' || customer_number,
    'customer' || customer_number || '@benchmark.local',
    TIMESTAMPTZ '2024-01-01 00:00:00+00'
        + (((customer_number::BIGINT * 104729) % 31536000) * INTERVAL '1 second')
FROM generate_series(1, :dataset_customers) AS customer_number;

INSERT INTO products (id, name, price, created_at) OVERRIDING SYSTEM VALUE
SELECT
    product_number,
    'Product ' || product_number,
    (((product_number::BIGINT * 7919) % 50000) + 100)::NUMERIC / 100,
    TIMESTAMPTZ '2024-01-01 00:00:00+00'
        + (((product_number::BIGINT * 65537) % 31536000) * INTERVAL '1 second')
FROM generate_series(1, :dataset_products) AS product_number;

INSERT INTO orders (id, customer_id, status, created_at) OVERRIDING SYSTEM VALUE
SELECT
    order_number,
    ((order_number::BIGINT * 7919) % :dataset_customers) + 1,
    CASE order_number % 4
        WHEN 0 THEN 'pending'
        WHEN 1 THEN 'paid'
        WHEN 2 THEN 'shipped'
        ELSE 'completed'
    END,
    TIMESTAMPTZ '2024-01-01 00:00:00+00'
        + (((order_number * 15485863::BIGINT) % 94608000) * INTERVAL '1 second')
FROM generate_series(1, :dataset_orders) AS order_number;

WITH generated_items AS (
    SELECT
        order_number AS order_id,
        ((order_number::BIGINT * 31 + item_number * 17) % :dataset_products) + 1 AS product_id,
        ((order_number::BIGINT + item_number * 13) % 5) + 1 AS quantity
    FROM generate_series(1, :dataset_orders) AS order_number
    CROSS JOIN generate_series(1, :dataset_items_per_order) AS item_number
)
INSERT INTO order_items (order_id, product_id, quantity, unit_price)
SELECT
    generated_items.order_id,
    generated_items.product_id,
    generated_items.quantity,
    products.price
FROM generated_items
JOIN products ON products.id = generated_items.product_id;

SELECT setval(pg_get_serial_sequence('customers', 'id'), :dataset_customers, TRUE);
SELECT setval(pg_get_serial_sequence('products', 'id'), :dataset_products, TRUE);
SELECT setval(pg_get_serial_sequence('orders', 'id'), :dataset_orders, TRUE);

INSERT INTO benchmark_metadata (key, value, updated_at)
VALUES
    ('dataset_seed', 'tcc-deterministic-v1', CURRENT_TIMESTAMP),
    ('customers', :'dataset_customers', CURRENT_TIMESTAMP),
    ('products', :'dataset_products', CURRENT_TIMESTAMP),
    ('orders', :'dataset_orders', CURRENT_TIMESTAMP),
    ('items_per_order', :'dataset_items_per_order', CURRENT_TIMESTAMP)
ON CONFLICT (key) DO UPDATE
SET value = EXCLUDED.value,
    updated_at = EXCLUDED.updated_at;

COMMIT;

ANALYZE customers;
ANALYZE products;
ANALYZE orders;
ANALYZE order_items;

SELECT key, value FROM benchmark_metadata ORDER BY key;

