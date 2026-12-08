import http from "k6/http";
import { check } from "k6";

const targetUrl = __ENV.TARGET_URL;
if (!targetUrl) {
  throw new Error("TARGET_URL must point to exactly one API");
}

export const options = {
  scenarios: {
    cpu_pilot: {
      executor: "constant-vus",
      vus: 1,
      duration: "30s",
    },
  },
  thresholds: {
    checks: ["rate==1"],
    http_req_failed: ["rate==0"],
  },
  summaryTrendStats: ["avg", "min", "med", "max", "p(90)", "p(95)", "p(99)"],
};

export default function () {
  const response = http.get(
    `${targetUrl}/api/v1/benchmarks/mandelbrot?size=256&maxIterations=500`,
    { tags: { name: "mandelbrot" } },
  );

  const body = response.json();
  check(response, {
    "status 200": (result) => result.status === 200,
    "parâmetros do Mandelbrot corretos":
      () => body.size === 256 && body.max_iterations === 500,
    "resposta contém estatísticas válidas":
      () => Number.isInteger(body.interior_points) && Number.isInteger(body.iteration_sum),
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
