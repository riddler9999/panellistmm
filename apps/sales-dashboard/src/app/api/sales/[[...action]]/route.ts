import { NextResponse } from "next/server";
import { cookieName, issueSession, previewKey, salesSession, sameOrigin, sessionDuration } from "@/lib/sales/session";
import { getOrders, runPreviewWorkflow } from "@/lib/sales/preview";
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
  const orders = getOrders(session.id, "sample");
  if (!action) return json({ source: "test", orders });
  if (action !== "slip" || !id || extra) return json({ error: "Not found" }, 404);
  const order = orders.find(order => order.id === id && order.slip);
  if (!order) return json({ error: "Slip unavailable" }, 404);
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
  if ((action !== "review" && action !== "activate" && action !== "mmqr") || !id || extra) {
    return json({ error: "Not found" }, 404);
  }
  const result = runPreviewWorkflow(session.id, id, action);
  if ("error" in result) return json({ error: result.error }, result.http);
  return json(result, result.failed ? 502 : 200);
}
