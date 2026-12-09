import { NextResponse } from "next/server";
import { dashboardAccess, dashboardStorage } from "@/lib/dashboard/access";
import { dashboardAccounts, validEmail } from "@/lib/dashboard/accounts";
import { pocketHrSettings } from "@/lib/knowledge/pocket-hr";

function json(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const settings = pocketHrSettings();
  if (!settings || request.headers.get("origin") !== settings.dashboard) {
    return json({ error: "Access denied." }, 403);
  }

  const principal = await dashboardAccess(true);
  if (principal.status !== 200) {
    const error = principal.status === 401 ? "Sign in required." : principal.status === 403
      ? "Superadmin access required." : "Account management is unavailable.";
    return json({ error }, principal.status);
  }

  const body = await request.formData().catch(() => null);
  const value = body?.get("email");
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  const password = body?.get("password");
  if (!validEmail(email) || typeof password !== "string" ||
      Buffer.byteLength(password, "utf8") > 72 || password.trim().length < 12) {
    return json({ error: "Enter a valid email and a password of at least 12 characters (72 bytes maximum)." }, 400);
  }

  const storage = dashboardStorage();
  if (!storage?.publishableKey) return json({ error: "Dashboard sign-in is unavailable." }, 503);

  const status = await dashboardAccounts(storage).createAdmin(email, password);
  if (status === 201) return json({ ok: true }, status);
  if (status === 409) return json({ error: "This email already has an account." }, status);
  if (status === 422) return json({ error: "Choose a stronger password." }, status);
  return json({ error: "Could not confirm account creation. Check the email before retrying." }, status);
}
