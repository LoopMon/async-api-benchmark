import http from "k6/http";
import { check } from "k6";

const pythonApiUrl = __ENV.PYTHON_API_URL || "http://localhost:8000";
const nodeApiUrl = __ENV.NODE_API_URL || "http://localhost:3000";

export const options = {
  vus: 1,
  iterations: 1,
  thresholds: {
    checks: ["rate==1"],
    http_req_failed: ["rate==0"],
  },
};

export default function () {
  const responses = http.batch([
    ["GET", `${pythonApiUrl}/health`],
    ["GET", `${nodeApiUrl}/health`],
  ]);

  check(responses[0], {
    "Python API respondeu 200": (response) => response.status === 200,
    "Python API respeitou o contrato": (response) =>
      response.json("status") === "ok" && response.json("service") === "python-api",
  });

  check(responses[1], {
    "Node API respondeu 200": (response) => response.status === 200,
    "Node API respeitou o contrato": (response) =>
      response.json("status") === "ok" && response.json("service") === "node-api",
  });
}

