import { NextResponse, type NextRequest } from "next/server";
import { liveKnowledgeMode } from "@/lib/knowledge/pocket-hr";

const dashboardPaths = new Set([
  "/sales", "/sales/chat", "/sales/orders", "/sales/payments", "/sales/services", "/sales/activation",
  "/sales/knowledge", "/sales/sign-in", "/sales/admin-accounts",
  "/api/sales/knowledge", "/api/sales/pocket-hr", "/api/sales/admin-accounts",
]);

export function proxy(request: NextRequest) {
  if (!liveKnowledgeMode() || dashboardPaths.has(request.nextUrl.pathname)) return NextResponse.next();
  if (request.nextUrl.pathname.startsWith("/api/")) return new NextResponse(null, { status: 404 });
  return NextResponse.redirect(new URL("/sales", request.url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
