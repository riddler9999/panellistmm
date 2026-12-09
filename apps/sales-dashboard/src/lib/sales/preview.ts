import { DatabaseSync } from "node:sqlite";

type Status = "waiting" | "review" | "confirmed" | "requested" | "ready" | "failed" | "missing";
type Message = { from: "Customer" | "Sale Agent"; text: string; time: string };
type Order = {
  id: string; customer: string; handle: string; product: string; amount: number;
  time: string; payment: Status; activation: Status; slip?: string; outcome?: "confirmation" | "failure";
  messages: Message[];
};

const examples: Order[] = [
  {
    id: "PN-1042", customer: "May Thazin", handle: "@may.demo", product: "Pocket HR · Team", amount: 65000,
    time: "10:42 AM", payment: "review", activation: "waiting", slip: "DEMO-MMQR-1042", outcome: "confirmation",
    messages: [
      { from: "Customer", text: "Hi! I’d like to start the Pocket HR Team plan.", time: "10:35 AM" },
      { from: "Sale Agent", text: "The Team plan is 65,000 MMK. You can pay via MMQR and share the transfer slip here.", time: "10:37 AM" },
      { from: "Customer", text: "I’ve transferred 65,000 MMK and attached the slip.", time: "10:42 AM" },
    ],
  },
  {
    id: "PN-1041", customer: "Kyaw Zin", handle: "@kyaw.demo", product: "Pocket HR · Starter", amount: 35000,
    time: "9:58 AM", payment: "review", activation: "waiting", slip: "DEMO-MMQR-1041", outcome: "failure",
    messages: [{ from: "Customer", text: "I’ve attached the transfer slip for the Starter plan.", time: "9:58 AM" }],
  },
  {
    id: "PN-1040", customer: "Hnin Ei", handle: "@hnin.demo", product: "Pocket HR · Team", amount: 65000,
    time: "9:24 AM", payment: "confirmed", activation: "requested", slip: "DEMO-MMQR-1040",
    messages: [{ from: "Sale Agent", text: "Your payment is confirmed. The activation request is with the account team.", time: "9:24 AM" }],
  },
  {
    id: "PN-1039", customer: "Aung Myat", handle: "@aung.demo", product: "Pocket HR · Starter", amount: 35000,
    time: "Yesterday", payment: "missing", activation: "waiting",
    messages: [{ from: "Customer", text: "Could you send me the MMQR for the Starter plan?", time: "Yesterday" }],
  },
  {
    id: "PN-1038", customer: "Su Mon", handle: "@su.demo", product: "Pocket HR · Team", amount: 65000,
    time: "Yesterday", payment: "confirmed", activation: "ready", slip: "DEMO-MMQR-1038",
    messages: [{ from: "Sale Agent", text: "The account team confirmed that your account is ready.", time: "Yesterday" }],
  },
];

export type { Order, Status };
export type Scenario = "sample" | "empty";
export type Operation = "review" | "activate" | "mmqr";
type WorkflowResult = { status: string; failed: boolean };

let database: DatabaseSync | undefined;

function db() {
  if (!database) {
    database = new DatabaseSync(process.env.SALES_PREVIEW_DB || "/tmp/panellist-sales-preview.sqlite");
    database.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS preview_operations (
        session_id TEXT NOT NULL, order_id TEXT NOT NULL, operation TEXT NOT NULL,
        status TEXT NOT NULL, failed INTEGER NOT NULL,
        PRIMARY KEY (session_id, order_id, operation)
      );
    `);
  }
  return database;
}

export function getOrders(sessionId: string, scenario: Scenario) {
  if (scenario === "empty") return [];
  const rows = db().prepare("SELECT order_id, operation, status FROM preview_operations WHERE session_id = ?")
    .all(sessionId);
  return examples.map((order): Order => {
    const review = rows.find(row => row.order_id === order.id && row.operation === "review");
    const activation = rows.find(row => row.order_id === order.id && row.operation === "activate");
    return {
      ...order,
      payment: review ? (review.status === "payment_confirmed" ? "confirmed" : "failed") : order.payment,
      activation: activation?.status === "account_pending" ? "requested" : order.activation,
    };
  });
}

export function runPreviewWorkflow(sessionId: string, id: string, operation: Operation) {
  const connection = db();
  connection.exec("BEGIN IMMEDIATE");
  try {
    const saved = connection.prepare(`
      SELECT status, failed FROM preview_operations WHERE session_id = ? AND order_id = ? AND operation = ?
    `).get(sessionId, id, operation);
    if (saved) return { status: String(saved.status), failed: Boolean(saved.failed), duplicate: true };

    const order = getOrders(sessionId, "sample").find(order => order.id === id);
    if (!order) return { error: "Order unavailable", http: 404 };
    const allowed = {
      review: order.payment === "review" && !!order.slip,
      activate: order.payment === "confirmed" && order.activation === "waiting",
      mmqr: order.payment === "missing",
    };
    if (!allowed[operation]) return { error: "Action unavailable for this order status", http: 409 };

    const responses: Record<Operation, WorkflowResult> = {
      review: order.outcome === "confirmation"
        ? { status: "payment_confirmed", failed: false }
        : { status: "workflow_failed", failed: true },
      activate: { status: "account_pending", failed: false },
      mmqr: { status: "mmqr_previewed", failed: false },
    };
    const result = responses[operation];
    connection.prepare("INSERT INTO preview_operations VALUES (?, ?, ?, ?, ?)")
      .run(sessionId, id, operation, result.status, Number(result.failed));
    connection.exec("COMMIT");
    return { ...result, duplicate: false };
  } finally {
    if (connection.isTransaction) connection.exec("ROLLBACK");
  }
}
