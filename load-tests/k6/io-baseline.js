import http from "k6/http";
import { check } from "k6";
import exec from "k6/execution";

const targetUrl = __ENV.TARGET_URL;
if (!targetUrl) {
  throw new Error("TARGET_URL must point to exactly one API");
}

export const options = {
  stages: [
    { duration: "30s", target: 20 },
    { duration: "2m", target: 20 },
    { duration: "15s", target: 0 },
  ],
  thresholds: {
    checks: ["rate>0.99"],
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<1000"],
  },
  summaryTrendStats: ["avg", "min", "med", "max", "p(90)", "p(95)", "p(99)"],
};

export default function () {
  const customerId = (exec.scenario.iterationInTest % 20_000) + 1;
  const url =
    `${targetUrl}/api/v1/customers/${customerId}/order-summary` +
    "?start=2024-01-01T00%3A00%3A00Z&end=2027-01-01T00%3A00%3A00Z";
  const response = http.get(url, {
    tags: { name: "customer-order-summary" },
  });

  check(response, {
    "status 200": (result) => result.status === 200,
    "cliente correto": (result) => result.json("customer_id") === customerId,
  });
}

export function handleSummary(data) {
  const runId = __ENV.RUN_ID;
  if (!runId || !/^[a-z0-9-]+$/u.test(runId)) {
    throw new Error("RUN_ID must contain only lowercase letters, numbers, and hyphens");
  }

  const serialized = JSON.stringify(data, null, 2);
  return {
    stdout: `${serialized}\n`,
    [`/results/${runId}.json`]: `${serialized}\n`,
  };
}

