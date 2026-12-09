import { NextResponse } from "next/server";
import { knowledgeAccess, knowledgeStore } from "@/lib/knowledge/store";
import { targetKey, textLimit } from "@/lib/knowledge/types";
import { sameOrigin } from "@/lib/sales/session";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const access = await knowledgeAccess();
  if ("status" in access) {
    const errors = { 401: "Sign in required.", 403: "Admin access required.", 503: "Knowledge Base unavailable." };
    return json({ error: errors[access.status] }, access.status);
  }
  const trustedOrigin = access.mode === "preview" ? sameOrigin(request) : request.headers.get("origin") === access.requestOrigin;
  if (!trustedOrigin) return json({ error: "Origin denied." }, 403);
  const data = await request.formData().catch(() => null);
  const store = knowledgeStore(access);
  try {
    if (data?.get("action") === "delete") {
      const id = data.get("id");
      if (typeof id !== "string" || !/^\d{1,19}$/.test(id) || data.get("confirm") !== id) {
        return json({ error: "Confirm which entry to delete." }, 400);
      }
      return await store.remove(id) ? json({ ok: true }) : json({ error: "Entry no longer available." }, 404);
    }
    if (data?.get("action") === "add") {
      const { title, text, target, language } = Object.fromEntries(data);
      const key = targetKey(target);
      if (typeof title !== "string" || typeof text !== "string" || !title.trim() || !text.trim() ||
          title.length > 160 || text.length > textLimit || !key || (language !== "my" && language !== "en")) {
        return json({ error: "Enter a title, knowledge text, agent and language." }, 400);
      }
      await store.add({ title: title.trim(), text: text.trim(), target: key, language });
      return json({ ok: true }, 201);
    }
    return json({ error: "Unknown action." }, 400);
  } catch (error) {
    return json({
      error: error instanceof Error && error.message === "kb_embedding_unavailable"
        ? "Could not index this entry. It has not been added."
        : "Could not confirm the database change. Refresh the list before retrying.",
    }, 503);
  }
}
