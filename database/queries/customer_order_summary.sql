WITH filtered_orders AS (
    SELECT o.id
    FROM orders AS o
    WHERE o.customer_id = $1
      AND o.created_at >= $2
      AND o.created_at < $3
),
order_totals AS (
    SELECT
        fo.id,
        SUM(oi.quantity)::BIGINT AS item_count,
        SUM(oi.quantity * oi.unit_price) AS order_total
    FROM filtered_orders AS fo
    JOIN order_items AS oi ON oi.order_id = fo.id
    GROUP BY fo.id
)
SELECT
    $1::BIGINT AS customer_id,
    COUNT(*)::INTEGER AS order_count,
    COALESCE(SUM(item_count), 0)::INTEGER AS item_count,
    COALESCE(SUM(order_total), 0)::NUMERIC(16, 2)::TEXT AS total_amount,
    COALESCE(AVG(order_total), 0)::NUMERIC(16, 2)::TEXT AS average_order_amount
FROM order_totals;

