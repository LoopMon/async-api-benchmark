import { readFileSync } from "node:fs";

import Fastify, { type FastifyInstance } from "fastify";
import { Pool, type PoolConfig } from "pg";

interface HealthResponse {
  status: "ok";
  service: "node-api";
}

interface SummaryQuerystring {
  start: string;
  end: string;
}

interface SummaryParams {
  customerId: string;
}

interface SummaryRow {
  customer_id: string;
  order_count: number;
  item_count: number;
  total_amount: string;
  average_order_amount: string;
}

interface OrderSummaryResponse {
  customer_id: number;
  order_count: number;
  item_count: number;
  total_amount: string;
  average_order_amount: string;
}

interface ErrorResponse {
  error: string;
}

interface MandelbrotQuerystring {
  size?: string;
  maxIterations?: string;
}

interface MandelbrotResponse {
  size: number;
  max_iterations: number;
  interior_points: number;
  iteration_sum: number;
}

function readPoolSize(): number {
  const value = Number.parseInt(process.env.DB_POOL_SIZE ?? "10", 10);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error("DB_POOL_SIZE must be a positive integer");
  }
  return value;
}

function createPool(): Pool {
  const config: PoolConfig = {
    connectionString:
      process.env.DATABASE_URL ??
      "postgresql://benchmark:benchmark@postgres:5432/benchmark",
    max: readPoolSize(),
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
  };
  return new Pool(config);
}

const summaryQuery = readFileSync(
  process.env.SUMMARY_QUERY_PATH ?? "/app/sql/customer_order_summary.sql",
  "utf8",
);

export function buildApp(): FastifyInstance {
  const app = Fastify({ logger: false });
  const pool = createPool();

  app.addHook("onReady", async () => {
    const client = await pool.connect();
    client.release();
  });

  app.addHook("onClose", async () => {
    await pool.end();
  });

  app.get<{ Reply: HealthResponse }>("/health", async () => ({
    status: "ok",
    service: "node-api",
  }));

  app.get<{
    Querystring: MandelbrotQuerystring;
    Reply: MandelbrotResponse | ErrorResponse;
  }>("/api/v1/benchmarks/mandelbrot", async (request, reply) => {
    const sizeText = request.query.size ?? "256";
    const iterationsText = request.query.maxIterations ?? "500";
    if (!/^\d+$/u.test(sizeText) || Number(sizeText) < 32 || Number(sizeText) > 512) {
      return reply.code(400).send({ error: "size must be an integer between 32 and 512" });
    }
    if (
      !/^\d+$/u.test(iterationsText) ||
      Number(iterationsText) < 50 ||
      Number(iterationsText) > 2000
    ) {
      return reply
        .code(400)
        .send({ error: "maxIterations must be an integer between 50 and 2000" });
    }

    const size = Number(sizeText);
    const maxIterations = Number(iterationsText);
    const xMin = -2.0;
    const xMax = 1.0;
    const yMin = -1.5;
    const yMax = 1.5;
    let interiorPoints = 0;
    let iterationSum = 0;

    for (let pixelY = 0; pixelY < size; pixelY += 1) {
      const cy = yMin + (pixelY / (size - 1)) * (yMax - yMin);
      for (let pixelX = 0; pixelX < size; pixelX += 1) {
        const cx = xMin + (pixelX / (size - 1)) * (xMax - xMin);
        let zx = 0.0;
        let zy = 0.0;
        let iterations = 0;
        while (zx * zx + zy * zy <= 4.0 && iterations < maxIterations) {
          const nextZx = zx * zx - zy * zy + cx;
          zy = 2.0 * zx * zy + cy;
          zx = nextZx;
          iterations += 1;
        }

        if (iterations === maxIterations) {
          interiorPoints += 1;
        }
        iterationSum += iterations;
      }
    }

    return reply.send({
      size,
      max_iterations: maxIterations,
      interior_points: interiorPoints,
      iteration_sum: iterationSum,
    });
  });

  app.get<{
    Params: SummaryParams;
    Querystring: SummaryQuerystring;
    Reply: OrderSummaryResponse | ErrorResponse;
  }>("/api/v1/customers/:customerId/order-summary", async (request, reply) => {
    if (!/^[1-9]\d*$/u.test(request.params.customerId)) {
      return reply.code(400).send({ error: "customerId must be a positive integer" });
    }
    const customerId = Number(request.params.customerId);
    const start = new Date(request.query.start);
    const end = new Date(request.query.end);

    if (!Number.isSafeInteger(customerId)) {
      return reply.code(400).send({ error: "customerId must be a positive integer" });
    }
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      return reply.code(400).send({ error: "start and end must be valid timestamps" });
    }
    if (
      !request.query.start.match(/(?:Z|[+-]\d{2}:\d{2})$/u) ||
      !request.query.end.match(/(?:Z|[+-]\d{2}:\d{2})$/u)
    ) {
      return reply.code(400).send({ error: "start and end must include a timezone" });
    }
    if (start >= end) {
      return reply.code(400).send({ error: "start must be earlier than end" });
    }

    const result = await pool.query<SummaryRow>(summaryQuery, [
      customerId,
      start.toISOString(),
      end.toISOString(),
    ]);
    const row = result.rows[0];
    if (row === undefined) {
      return reply.code(500).send({ error: "summary query returned no row" });
    }

    return reply.send({
      customer_id: Number(row.customer_id),
      order_count: row.order_count,
      item_count: row.item_count,
      total_amount: row.total_amount,
      average_order_amount: row.average_order_amount,
    });
  });

  return app;
}

const app = buildApp();

try {
  await app.listen({ host: "0.0.0.0", port: 3000 });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}

