import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const cookieName = "panellist_sales_preview";
export const sessionDuration = 8 * 60 * 60;

export function previewKey() {
  const key = process.env.SALES_PREVIEW_SESSION_KEY;
  return process.env.SALES_PREVIEW === "1" && key && key.length >= 32 ? key : null;
}

export function issueSession(role: "agent" | "viewer") {
  const key = previewKey();
  if (!key) throw new Error("Preview unavailable");
  const payload = [role, randomUUID(), Math.floor(Date.now() / 1000) + sessionDuration].join(".");
  return payload + "." + createHmac("sha256", key).update(payload).digest("hex");
}

export async function salesSession() {
  const key = previewKey();
  const token = (await cookies()).get(cookieName)?.value;
  if (!key || !token) return null;
  const [role, id, expires, signature, extra] = token.split(".");
  if (extra !== undefined || (role !== "agent" && role !== "viewer") ||
      !/^[a-f0-9-]{36}$/.test(id ?? "") || !/^\d+$/.test(expires ?? "") ||
      Number(expires) <= Date.now() / 1000 || !/^[a-f0-9]{64}$/.test(signature ?? "")) return null;
  const expected = createHmac("sha256", key).update([role, id, expires].join(".")).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, "hex"))) return null;
  return { role, id };
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const configured = process.env.SALES_PREVIEW_ORIGIN;
  return origin === (configured || new URL(request.url).origin) ||
    (process.env.SALES_PREVIEW_LOCAL === "1" && origin === "http://127.0.0.1:3000");
}
