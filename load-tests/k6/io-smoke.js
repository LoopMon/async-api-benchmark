import http from "k6/http";
import { check } from "k6";

const pythonApiUrl = __ENV.PYTHON_API_URL || "http://localhost:8000";
const nodeApiUrl = __ENV.NODE_API_URL || "http://localhost:3000";
const path =
  "/api/v1/customers/1/order-summary" +
  "?start=2024-01-01T00%3A00%3A00Z&end=2027-01-01T00%3A00%3A00Z";

export const options = {
  vus: 1,
  iterations: 1,
  thresholds: {
    checks: ["rate==1"],
    http_req_failed: ["rate==0"],
  },
};

export default function () {
  const [pythonResponse, nodeResponse] = http.batch([
    ["GET", `${pythonApiUrl}${path}`],
    ["GET", `${nodeApiUrl}${path}`],
  ]);

  check(pythonResponse, {
    "Python I/O respondeu 200": (response) => response.status === 200,
  });
  check(nodeResponse, {
    "Node I/O respondeu 200": (response) => response.status === 200,
  });

  const pythonBody = pythonResponse.json();
  const nodeBody = nodeResponse.json();
  check({ pythonBody, nodeBody }, {
    "implementações produziram a mesma resposta": ({ pythonBody, nodeBody }) =>
      pythonBody.customer_id === nodeBody.customer_id &&
      pythonBody.order_count === nodeBody.order_count &&
      pythonBody.item_count === nodeBody.item_count &&
      pythonBody.total_amount === nodeBody.total_amount &&
      pythonBody.average_order_amount === nodeBody.average_order_amount,
    "resposta contém pedidos": ({ pythonBody }) => pythonBody.order_count > 0,
  });
}

