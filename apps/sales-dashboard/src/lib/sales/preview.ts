import { DatabaseSync } from "node:sqlite";

type Status = "waiting" | "review" | "confirmed" | "requested" | "ready" | "failed" | "missing" | "rejected";
type Message = { from: "Customer" | "Sale Agent" | "Admin"; text: string; time: string };
type Order = {
  id: string; customer: string; handle: string; product: string; amount: number;
  time: string; payment: Status; activation: Status; slip?: string; outcome?: "confirmation" | "failure";
  messages: Message[]; email?: string; paused?: boolean;
};

const examples: Order[] = [
  {
    id: "PN-1042", customer: "May Thazin", handle: "@may.demo", product: "Pocket HR · Team", amount: 65000,
    time: "10:42 AM", payment: "review", activation: "waiting", slip: "DEMO-MMQR-1042", outcome: "confirmation", email: "may@example.test",
    messages: [
      { from: "Customer", text: "Hi! I’d like to start the Pocket HR Team plan.", time: "10:35 AM" },
      { from: "Sale Agent", text: "The Team plan is 65,000 MMK. You can pay via MMQR and share the transfer slip here.", time: "10:37 AM" },
      { from: "Customer", text: "I’ve transferred 65,000 MMK and attached the slip.", time: "10:42 AM" },
    ],
  },
  {
    id: "PN-1041", customer: "Kyaw Zin", handle: "@kyaw.demo", product: "Pocket HR · Starter", amount: 35000,
    time: "9:58 AM", payment: "review", activation: "waiting", slip: "DEMO-MMQR-1041", outcome: "failure", email: "kyaw@example.test",
    messages: [{ from: "Customer", text: "I’ve attached the transfer slip for the Starter plan.", time: "9:58 AM" }],
  },
  {
    id: "PN-1040", customer: "Hnin Ei", handle: "@hnin.demo", product: "Pocket HR · Team", amount: 65000,
    time: "9:24 AM", payment: "confirmed", activation: "requested", slip: "DEMO-MMQR-1040", email: "hnin@example.test",
    messages: [{ from: "Sale Agent", text: "Your payment is confirmed. The activation request is with the account team.", time: "9:24 AM" }],
  },
  {
    id: "PN-1039", customer: "Aung Myat", handle: "@aung.demo", product: "Pocket HR · Starter", amount: 35000,
    time: "Yesterday", payment: "missing", activation: "waiting",
    messages: [{ from: "Customer", text: "Could you send me the MMQR for the Starter plan?", time: "Yesterday" }],
  },
  {
    id: "PN-1038", customer: "Su Mon", handle: "@su.demo", product: "Pocket HR · Team", amount: 65000,
    time: "Yesterday", payment: "confirmed", activation: "ready", slip: "DEMO-MMQR-1038", email: "su@example.test",
    messages: [{ from: "Sale Agent", text: "The account team confirmed that your account is ready.", time: "Yesterday" }],
  },
];

export type { Order, Status };
export type Scenario = "sample" | "empty";
export type Operation = "review" | "activate" | "mmqr";
type WorkflowResult = { status: string; failed: boolean };

let database: DatabaseSync | undefined;

export function previewDatabase() {
  if (!database) {
    database = new DatabaseSync(process.env.SALES_PREVIEW_DB || "/tmp/panellist-sales-preview.sqlite");
    database.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS preview_operations (
        session_id TEXT NOT NULL, order_id TEXT NOT NULL, operation TEXT NOT NULL,
        status TEXT NOT NULL, failed INTEGER NOT NULL,
        PRIMARY KEY (session_id, order_id, operation)
      );
      CREATE TABLE IF NOT EXISTS preview_chat (
        session_id TEXT NOT NULL, order_id TEXT NOT NULL, paused INTEGER NOT NULL,
        PRIMARY KEY (session_id, order_id)
      );
      CREATE TABLE IF NOT EXISTS preview_replies (
        session_id TEXT NOT NULL, order_id TEXT NOT NULL, request_id TEXT NOT NULL,
        body TEXT NOT NULL, created_at TEXT NOT NULL,
        PRIMARY KEY (session_id, order_id, request_id)
      );
      CREATE TABLE IF NOT EXISTS preview_knowledge (
        id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL,
        title TEXT NOT NULL, text TEXT NOT NULL, category TEXT NOT NULL, language TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        UNIQUE (session_id, title, text, category, language)
      );
      CREATE INDEX IF NOT EXISTS preview_knowledge_session ON preview_knowledge (session_id, id);
      CREATE TABLE IF NOT EXISTS preview_services (
        session_id TEXT NOT NULL, service_id TEXT NOT NULL, name TEXT NOT NULL,
        price INTEGER NOT NULL, description TEXT NOT NULL, reply_style TEXT NOT NULL,
        PRIMARY KEY (session_id, service_id)
      );
    `);
  }
  return database;
}

export function getOrders(sessionId: string, scenario: Scenario) {
  if (scenario === "empty") return [];
  const rows = previewDatabase().prepare("SELECT order_id, operation, status FROM preview_operations WHERE session_id = ?")
    .all(sessionId);
  const chat = previewDatabase().prepare("SELECT order_id, paused FROM preview_chat WHERE session_id = ?").all(sessionId);
  const replies = previewDatabase().prepare("SELECT order_id, body, created_at FROM preview_replies WHERE session_id = ? ORDER BY rowid").all(sessionId);
  return examples.map((order): Order => {
    const review = rows.find(row => row.order_id === order.id && row.operation === "review");
    const activation = rows.find(row => row.order_id === order.id && row.operation === "activate");
    const done = rows.some(row => row.order_id === order.id && row.operation === "done");
    const payment = (review?.status === "payment_confirmed" || review?.status === "payment_approved") ? "confirmed"
      : review?.status === "payment_rejected" ? "rejected"
      : review ? "failed" : order.payment;
    return {
      ...order,
      paused: Boolean(chat.find(row => row.order_id === order.id)?.paused),
      messages: [...order.messages, ...replies.filter(row => row.order_id === order.id).map((row): Message => ({
        from: "Admin", text: String(row.body), time: String(row.created_at),
      }))],
      payment,
      activation: done ? "ready" : activation?.status === "account_pending" || (review?.status === "payment_approved" && order.email) ? "requested" : order.activation,
    };
  });
}

export function runPreviewWorkflow(sessionId: string, id: string, operation: Operation | "approve" | "reject" | "done") {
  const key = operation === "approve" || operation === "reject" ? "review" : operation;
  const connection = previewDatabase();
  connection.exec("BEGIN IMMEDIATE");
  try {
    const saved = connection.prepare(`
      SELECT status, failed FROM preview_operations WHERE session_id = ? AND order_id = ? AND operation = ?
    `).get(sessionId, id, key);
    if (saved && ((operation === "approve" && saved.status !== "payment_approved") ||
      (operation === "reject" && saved.status !== "payment_rejected"))) {
      return { error: "This order has already been reviewed", http: 409 };
    }
    if (saved) return { status: String(saved.status), failed: Boolean(saved.failed), duplicate: true };

    const order = getOrders(sessionId, "sample").find(order => order.id === id);
    if (!order) return { error: "Order unavailable", http: 404 };
    const allowed = {
      review: order.payment === "review" && !!order.slip,
      approve: order.payment === "review" && !!order.slip,
      reject: order.payment === "review" && !!order.slip,
      done: order.payment === "confirmed" && order.activation === "requested" && !!order.email,
      activate: order.payment === "confirmed" && order.activation === "waiting",
      mmqr: order.payment === "missing",
    };
    if (!allowed[operation]) return { error: "Action unavailable for this order status", http: 409 };

    const responses: Record<typeof operation, WorkflowResult> = {
      approve: { status: "payment_approved", failed: false },
      reject: { status: "payment_rejected", failed: false },
      done: { status: "account_ready", failed: false },
      review: order.outcome === "confirmation"
        ? { status: "payment_confirmed", failed: false }
        : { status: "workflow_failed", failed: true },
      activate: { status: "account_pending", failed: false },
      mmqr: { status: "mmqr_previewed", failed: false },
    };
    const result = responses[operation];
    connection.prepare("INSERT INTO preview_operations VALUES (?, ?, ?, ?, ?)")
      .run(sessionId, id, key, result.status, Number(result.failed));
    connection.exec("COMMIT");
    return { ...result, duplicate: false };
  } finally {
    if (connection.isTransaction) connection.exec("ROLLBACK");
  }
}

export type Service = { id: string; name: string; price: number; description: string; replyStyle: string };

export function services(sessionId: string) {
  return previewDatabase().prepare(`
    SELECT service_id AS id, name, price, description, reply_style AS replyStyle
    FROM preview_services WHERE session_id = ? ORDER BY rowid DESC
  `).all(sessionId).map((row): Service => ({
    id: String(row.id),
    name: String(row.name),
    price: Number(row.price),
    description: String(row.description),
    replyStyle: String(row.replyStyle),
  }));
}

export function saveService(sessionId: string, service: Service, create: boolean) {
  const fields = [service.name, service.price, service.description, service.replyStyle];
  if (create) {
    previewDatabase().prepare(`
      INSERT INTO preview_services (name, price, description, reply_style, session_id, service_id)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING
    `).run(...fields, sessionId, service.id);
    return true;
  }
  return Number(previewDatabase().prepare(`
    UPDATE preview_services SET name = ?, price = ?, description = ?, reply_style = ?
    WHERE session_id = ? AND service_id = ?
  `).run(...fields, sessionId, service.id).changes) === 1;
}

export function updateChat(sessionId: string, id: string, action: "pause" | "resume" | "reply", reply?: { id: string; text: string }) {
  if (!examples.some(order => order.id === id)) return false;
  const connection = previewDatabase();
  connection.exec("BEGIN IMMEDIATE");
  try {
    if (reply) {
      const inserted = connection.prepare("INSERT INTO preview_replies VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING")
        .run(sessionId, id, reply.id, reply.text, new Date().toISOString().slice(11, 16) + " UTC");
      if (!inserted.changes) return true;
    }
    connection.prepare(`
      INSERT INTO preview_chat VALUES (?, ?, ?)
      ON CONFLICT (session_id, order_id) DO UPDATE SET paused = excluded.paused
    `).run(sessionId, id, Number(action !== "resume"));
    connection.exec("COMMIT");
    return true;
  } finally {
    if (connection.isTransaction) connection.exec("ROLLBACK");
  }
}
