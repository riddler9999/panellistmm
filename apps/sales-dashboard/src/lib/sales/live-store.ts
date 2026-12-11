import type { Service } from "./preview";

type Connection = { origin: string; key: string };
type CatalogueRow = { fact_key: string; title: string; price_mmk: number; answer_my: string | null; answer_en: string | null; reply_style: string | null };
export type LiveChat = { chat_id: string; customer_name: string; handle: string | null; paused: boolean };
export type LiveOrder = {
  id: string; chat_id: string; product_title: string; amount_mmk: number;
  payment_status: "waiting" | "review" | "approved" | "rejected";
  activation_status: "waiting" | "requested" | "ready";
  panellist_sale_delivery: { status: DeliveryStatus }[];
  customer_email: string | null; slip_ref: string | null;
  panellist_sale_conversations: Pick<LiveChat, "customer_name" | "handle">;
};
type LiveMessage = { id: string; sender: "customer" | "agent" | "admin"; body: string; created_at: string };
type DeliveryStatus = "queued" | "sending" | "sent" | "failed";
type Delivery = { id: string; body: string; status: DeliveryStatus; created_at: string };
type Slip = { content_type: string; file_base64: string };
export const saleIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const chatIdPattern = /^[1-9][0-9]{0,19}$/;
export const serviceKeyPattern = /^[A-Za-z0-9_.-]{1,120}$/;
const chatProjection = "chat_id,customer_name,handle,paused";
const orderProjection = "id,chat_id,product_title,amount_mmk,payment_status,activation_status,customer_email,slip_ref,panellist_sale_conversations!inner(customer_name,handle),panellist_sale_delivery(status)";
const projection = "fact_key,title,price_mmk,answer_my,answer_en,reply_style";

function service(row: CatalogueRow): Service {
  return {
    id: row.fact_key, name: row.title, price: row.price_mmk,
    description: row.answer_my ?? row.answer_en ?? "", replyStyle: row.reply_style ?? "",
  };
}

export function liveSales(connection: Connection) {
  async function fetchDb(path: string, options?: { method: "POST" | "PATCH" | "HEAD" | "DELETE"; data?: unknown; ignoreConflict?: boolean }) {
    const response = await fetch(connection.origin + "/rest/v1/" + path, {
      method: options?.method ?? "GET",
      headers: {
        apikey: connection.key,
        ...(connection.key.startsWith("sb_secret_") ? {} : { Authorization: "Bearer " + connection.key }),
        "Content-Type": "application/json",
        Prefer: options?.method === "HEAD" ? "count=exact"
          : options?.method === "DELETE" ? "return=minimal"
          : options?.ignoreConflict ? "resolution=ignore-duplicates,return=representation" : "return=representation",
      },
      body: options?.data === undefined ? undefined : JSON.stringify(options.data),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok && !(options?.method === "DELETE" && response.status === 409)) {
      throw new Error("sales_storage_unavailable");
    }
    return response;
  }

  async function request<T>(path: string, options?: { method: "POST" | "PATCH"; data: unknown; ignoreConflict?: boolean }) {
    return await (await fetchDb(path, options)).json() as T;
  }

  async function countOrders(filters: Record<string, string>) {
    const params = new URLSearchParams({ select: "id", ...filters });
    const response = await fetchDb("panellist_sale_orders?" + params, { method: "HEAD" });
    const total = response.headers.get("content-range")?.split("/")[1];
    if (!total || !/^\d+$/.test(total)) throw new Error("sales_count_unavailable");
    return Number(total);
  }

  function filterByCustomer(params: URLSearchParams, text: string, path = "or") {
    if (!text) return;
    const literal = text.replaceAll("*", "").replace(/[\\%_"]/g, "\\$&");
    if (literal) params.set(path, `(customer_name.ilike."%${literal}%",handle.ilike."%${literal}%")`);
  }

  function rpc(name: string, data: Record<string, unknown>) {
    return request<boolean>("rpc/panellist_sale_" + name, { method: "POST", data });
  }

  return {
    async overview() {
      return Promise.all([
        countOrders({ payment_status: "eq.review" }),
        countOrders({ payment_status: "neq.rejected", activation_status: "neq.ready" }),
        countOrders({ activation_status: "eq.requested" }),
      ]);
    },
    async listChats(query: string) {
      const params = new URLSearchParams({ select: chatProjection, order: "updated_at.desc", limit: "100" });
      filterByCustomer(params, query);
      return request<LiveChat[]>("panellist_sale_conversations?" + params);
    },
    async readChat(id: string) {
      const params = new URLSearchParams({ select: chatProjection, chat_id: "eq." + id, limit: "1" });
      const [chat] = await request<LiveChat[]>("panellist_sale_conversations?" + params);
      return chat ?? null;
    },
    async listMessages(id: string) {
      const params = new URLSearchParams({ select: "id::text,sender,body,created_at", chat_id: "eq." + id, order: "id.desc", limit: "100" });
      const messages = await request<LiveMessage[]>("panellist_sale_messages?" + params);
      return messages.reverse();
    },
    async listDelivery(id: string) {
      const params = new URLSearchParams({
        select: "id,body,status,created_at", chat_id: "eq." + id, kind: "eq.admin",
        status: "in.(queued,sending,failed)", order: "created_at.desc", limit: "10",
      });
      return request<Delivery[]>("panellist_sale_delivery?" + params);
    },
    async listOrders(scope: "orders" | "payments" | "activation", query: string, chat?: string) {
      const params = new URLSearchParams({ select: orderProjection, order: "created_at.desc", limit: "100", "panellist_sale_delivery.kind": "eq.credential" });
      if (scope === "activation") params.set("activation_status", "in.(requested,ready)");
      if (scope === "payments") params.set("slip_ref", "not.is.null");
      if (chat) params.set("chat_id", "eq." + chat);
      filterByCustomer(params, query, "panellist_sale_conversations.or");
      return request<LiveOrder[]>("panellist_sale_orders?" + params);
    },
    async readOrder(id: string) {
      const params = new URLSearchParams({ select: orderProjection, id: "eq." + id, limit: "1", "panellist_sale_delivery.kind": "eq.credential" });
      const [order] = await request<LiveOrder[]>("panellist_sale_orders?" + params);
      return order ?? null;
    },
    async slip(id: string) {
      const params = new URLSearchParams({ select: "content_type,file_base64", order_id: "eq." + id, limit: "1" });
      const [slip] = await request<Slip[]>("panellist_sale_slips?" + params);
      return slip ?? null;
    },
    async pause(id: string, paused: boolean) {
      const params = new URLSearchParams({ select: "chat_id", chat_id: "eq." + id });
      const changed = await request<Array<{ chat_id: string }>>("panellist_sale_conversations?" + params, {
        method: "PATCH", data: { paused, updated_at: new Date().toISOString() },
      });
      return changed.length === 1;
    },
    queueReply(id: string, requestId: string, text: string) {
      return rpc("queue_reply", { p_chat_id: id, p_id: requestId, p_body: text });
    },
    review(id: string, decision: "approved" | "rejected") {
      return rpc("review", { p_order_id: id, p_decision: decision });
    },
    complete(id: string, password: string) {
      return rpc("complete", { p_order_id: id, p_password: password });
    },
    async listServices() {
      const params = new URLSearchParams({ select: projection, order: "title.asc", active: "eq.true" });
      const rows = await request<CatalogueRow[]>("panellist_sale_catalog?" + params);
      return rows.map(service);
    },
    async deleteService(id: string) {
      const params = new URLSearchParams({ fact_key: "eq." + id });
      const response = await fetchDb("panellist_sale_catalog?" + params, { method: "DELETE" });
      return response.ok;
    },
    async saveService(entry: Service, create: boolean) {
      const values = {
        title: entry.name, price_mmk: entry.price, answer_my: entry.description,
        reply_style: entry.replyStyle, updated_at: new Date().toISOString(),
      };
      const scope = new URLSearchParams({ select: projection, fact_key: "eq." + entry.id, active: "eq.true" });
      const createQuery = new URLSearchParams({ select: projection, on_conflict: "fact_key" });
      const [written] = create
        ? await request<CatalogueRow[]>("panellist_sale_catalog?" + createQuery, {
          method: "POST", data: { fact_key: entry.id, ...values, active: true }, ignoreConflict: true,
        })
        : await request<CatalogueRow[]>("panellist_sale_catalog?" + scope, { method: "PATCH", data: values });
      if (written) return service(written);
      if (!create) return null;

      const [existing] = await request<CatalogueRow[]>("panellist_sale_catalog?" + scope);
      if (!existing) return null;
      const saved = service(existing);
      return saved.name === entry.name && saved.description === entry.description &&
        saved.price === entry.price && saved.replyStyle === entry.replyStyle ? saved : null;
    },
  };
}
