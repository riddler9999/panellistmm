import { NextResponse } from "next/server";
import { dashboardAccess } from "@/lib/dashboard/access";
import { pocketHrSettings } from "@/lib/knowledge/pocket-hr";
import { chatIdPattern, liveSales, saleIdPattern } from "@/lib/sales/live-store";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

type Context = { params: Promise<{ action: string; id: string }> };

export async function POST(request: Request, { params }: Context) {
  const settings = pocketHrSettings();
  if (!settings || request.headers.get("origin") !== settings.dashboard) return json({ error: "Access denied." }, 403);
  const access = await dashboardAccess();
  if (access.status !== 200) return json({ error: "Dashboard Admin access required." }, access.status);

  const { id, action } = await params;
  const store = liveSales(access);
  try {
    let saved: boolean;
    if (chatIdPattern.test(id) && (action === "pause" || action === "resume")) {
      saved = await store.pause(id, action === "pause");
    } else if (chatIdPattern.test(id) && action === "reply") {
      const details = await request.formData().catch(() => null);
      const requestId = details?.get("requestId"), message = details?.get("message");
      if (typeof requestId !== "string" || !saleIdPattern.test(requestId) ||
          typeof message !== "string" || !message.trim() || message.length > 2000) {
        return json({ error: "Enter a reply." }, 400);
      }
      saved = await store.queueReply(id, requestId, message.trim());
    } else if (saleIdPattern.test(id) && (action === "approve" || action === "reject")) {
      saved = await store.review(id, action === "approve" ? "approved" : "rejected");
    } else if (saleIdPattern.test(id) && action === "done") {
      const details = await request.formData().catch(() => null);
      const password = details?.get("password");
      if (typeof password !== "string" || password.length > 128 || password.trim().length < 8) {
        return json({ error: "Enter the initial account password." }, 400);
      }
      saved = await store.complete(id, password);
    } else {
      return json({ error: "Action unavailable." }, 404);
    }
    return saved ? json({ ok: true }) : json({ error: "The current record no longer allows this action. Refresh and check its status." }, 409);
  } catch {
    return json({ error: "Could not confirm the action. Refresh the record before retrying." }, 503);
  }
}
