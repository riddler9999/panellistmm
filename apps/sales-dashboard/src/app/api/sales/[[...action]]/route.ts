import { NextResponse } from "next/server";
import { cookieName, issueSession, previewKey, salesSession, sameOrigin, sessionDuration } from "@/lib/sales/session";
import { getOrders, runPreviewWorkflow, saveService, services, updateChat } from "@/lib/sales/preview";
import { slipScreenshot } from "@/lib/sales/screenshot";
import { receiptPdf } from "@/lib/sales/receipt";

type Context = { params: Promise<{ action?: string[] }> };
const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: privateHeaders });
}

async function authorize() {
  const session = await salesSession();
  if (!session) return json({ error: "Sign in required" }, 401);
  if (session.role !== "agent") return json({ error: "Sales access required" }, 403);
  return session;
}

export async function GET(_request: Request, { params }: Context) {
  const session = await authorize();
  if (session instanceof Response) return session;
  const [action, id, extra] = (await params).action ?? [];
  if (action === "agent-catalogue" && !id) {
    return json({ source: "test", services: services(session.id).map(service => ({
      factKey: service.id, title: service.name, priceMMK: service.price,
      description: service.description, replyStyle: service.replyStyle, isActive: true,
    })) });
  }
  const orders = getOrders(session.id, "sample");
  if (!action) return json({ source: "test", orders });
  if ((action !== "slip" && action !== "screenshot") || !id || extra) return json({ error: "Not found" }, 404);
  const order = orders.find(order => order.id === id && order.slip);
  if (!order) return json({ error: "Slip unavailable" }, 404);
  if (action === "screenshot") return slipScreenshot(order, privateHeaders);
  return new Response(receiptPdf(order), {
    headers: {
      ...privateHeaders,
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${order.id}-test-slip.pdf"`,
    },
  });
}

export async function POST(request: Request, { params }: Context) {
  if (!sameOrigin(request)) return json({ error: "Origin denied" }, 403);
  const [action, id, extra] = (await params).action ?? [];
  if (action === "sign-in" && !id && previewKey()) {
    const form = await request.formData().catch(() => null);
    const role = form?.get("role");
    if (role !== "agent" && role !== "viewer") return json({ error: "Invalid preview role" }, 400);
    const response = new NextResponse(null, { status: 303, headers: { ...privateHeaders, Location: "/sales" } });
    response.cookies.set(cookieName, issueSession(role), {
      httpOnly: true, sameSite: "lax", secure: request.headers.get("origin")?.startsWith("https://"),
      path: "/", maxAge: sessionDuration,
    });
    return response;
  }
  if (action === "sign-out" && !id) {
    const response = new NextResponse(null, { status: 303, headers: { ...privateHeaders, Location: "/sales/sign-in" } });
    response.cookies.delete(cookieName);
    return response;
  }
  const session = await authorize();
  if (session instanceof Response) return session;
  if (extra) return json({ error: "Not found" }, 404);
  if (action === "service" && id && uuid.test(id)) {
    const body = await request.formData().catch(() => null);
    const name = field(body, "name", 120);
    const description = field(body, "description", 2000);
    const replyStyle = field(body, "replyStyle", 2000);
    const priceInput = field(body, "price", 10);
    if (!name || !description || !replyStyle || !/^\d{1,10}$/.test(priceInput)) {
      return json({ error: "Enter a name, whole MMK price, description, and reply style." }, 400);
    }
    const service = { id, name, description, replyStyle, price: Number(priceInput) };
    return saveService(session.id, service, body?.get("mode") === "create")
      ? json({ status: "service_active", service: services(session.id).find(entry => entry.id === id) })
      : json({ error: "Service not found" }, 404);
  }
  if (id && (action === "pause" || action === "resume" || action === "reply")) {
    let reply;
    if (action === "reply") {
      const body = await request.formData().catch(() => null);
      const requestId = field(body, "requestId", 36);
      const message = field(body, "message", 2000);
      if (!uuid.test(requestId) || !message) return json({ error: "Enter a reply." }, 400);
      reply = { id: requestId, text: message };
    }
    return updateChat(session.id, id, action, reply)
      ? json({ status: action })
      : json({ error: "Conversation not found" }, 404);
  }
  if (!id || (action !== "review" && action !== "activate" && action !== "mmqr" &&
      action !== "approve" && action !== "reject" && action !== "done")) {
    return json({ error: "Not found" }, 404);
  }
  if (action === "done") {
    const form = await request.formData().catch(() => null);
    const password = form?.get("password");
    if (typeof password !== "string" || password.trim().length < 8 || password.length > 128) {
      return json({ error: "Enter a test password of 8–128 characters." }, 400);
    }
  }
  const result = runPreviewWorkflow(session.id, id, action);
  if ("error" in result) return json({ error: result.error }, result.http);
  return json(result, result.failed ? 502 : 200);
}

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function field(form: FormData | null, name: string, max: number) {
  const value = form?.get(name);
  return typeof value === "string" && value.length <= max ? value.trim() : "";
}
