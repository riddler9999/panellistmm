import { NextResponse } from "next/server";
import { dashboardAccess } from "@/lib/dashboard/access";
import { pocketHrSettings } from "@/lib/knowledge/pocket-hr";
import { liveSales, serviceKeyPattern } from "@/lib/sales/live-store";

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function mutateService(request: Request, context: { params: Promise<{ id: string }> }) {
  const settings = pocketHrSettings();
  if (!settings || request.headers.get("origin") !== settings.dashboard) return reply({ error: "Access denied." }, 403);
  const access = await dashboardAccess();
  if (access.status !== 200) return reply({ error: "Dashboard Admin access required." }, access.status);

  const { id } = await context.params;
  if (!serviceKeyPattern.test(id)) return reply({ error: "Service unavailable." }, 404);
  const catalogue = liveSales(access);
  if (request.method === "DELETE") {
    try {
      return await catalogue.deleteService(id)
        ? reply({ ok: true })
        : reply({ error: "This service is linked to an order and could not be deleted." }, 409);
    } catch {
      return reply({ error: "Could not confirm the deletion. Reload the catalogue before retrying." }, 503);
    }
  }
  const form = await request.formData().catch(() => null);
  const name = field(form, "name", 120);
  const description = field(form, "description", 2000);
  const replyStyle = field(form, "replyStyle", 2000);
  const amount = field(form, "price", 10);
  const price = Number(amount);
  const mode = form?.get("mode");
  if (!name || !description || !/^\d{1,10}$/.test(amount) || price > 2147483647 ||
      (mode !== "create" && mode !== "edit")) {
    return reply({ error: "Enter a service name, description and valid MMK price." }, 400);
  }

  try {
    const service = await catalogue.saveService({ id, name, price, description, replyStyle }, mode === "create");
    return service ? reply({ service }) : reply({ error: "Service unavailable or changed. Reload the catalogue." }, 409);
  } catch {
    return reply({ error: "Could not confirm the catalogue change." }, 503);
  }
}

export const POST = mutateService;
export const DELETE = mutateService;

function field(form: FormData | null, name: string, max: number) {
  const value = form?.get(name);
  return typeof value === "string" && value.length <= max ? value.trim() : "";
}
