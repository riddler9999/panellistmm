import { dashboardAccess } from "@/lib/dashboard/access";
import { liveSales, saleIdPattern } from "@/lib/sales/live-store";

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; sandbox",
};

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const access = await dashboardAccess();
  if (access.status !== 200) return new Response(null, { status: access.status, headers: privateHeaders });
  const { id } = await context.params;
  if (!saleIdPattern.test(id)) return new Response(null, { status: 404, headers: privateHeaders });
  try {
    const slip = await liveSales(access).slip(id);
    if (!slip || !["image/jpeg", "image/png", "image/webp"].includes(slip.content_type)) {
      return new Response(null, { status: 404, headers: privateHeaders });
    }
    return new Response(Uint8Array.from(Buffer.from(slip.file_base64, "base64")), {
      headers: { ...privateHeaders, "Content-Type": slip.content_type, "Content-Disposition": "inline" },
    });
  } catch {
    return new Response(null, { status: 503, headers: privateHeaders });
  }
}
