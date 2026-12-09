import { cookies } from "next/headers";
import { previewDatabase } from "@/lib/sales/preview";
import { previewKey, salesSession } from "@/lib/sales/session";
import { categories, pageSize, type Entry, type EntryInput, type Search } from "./types";
import { supabaseKnowledge } from "./supabase";

function httpsOrigin(value: string | undefined) {
  try {
    const url = new URL(value ?? "");
    if (url.protocol === "https:" && !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash) {
      return url.origin;
    }
  } catch {
    return null;
  }
  return null;
}

type Access =
  | { mode: "preview"; sessionId: string }
  | { mode: "supabase"; origin: string; key: string; geminiKey?: string; requestOrigin: string }
  | { status: 401 | 403 | 503 };

export async function knowledgeAccess(): Promise<Access> {
  if (process.env.SALES_PREVIEW === "1") {
    if (!previewKey()) return { status: 503 };
    const session = await salesSession();
    if (!session) return { status: 401 };
    return session.role === "agent" ? { mode: "preview", sessionId: session.id } : { status: 403 };
  }

  const pocketHrOrigin = httpsOrigin(process.env.HR_KB_POCKET_HR_ORIGIN);
  const requestOrigin = httpsOrigin(process.env.HR_KB_DASHBOARD_ORIGIN);
  const origin = httpsOrigin(process.env.SUPABASE_URL);
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (process.env.HR_KB_MODE !== "supabase" || !pocketHrOrigin || !requestOrigin || !origin || !key) {
    return { status: 503 };
  }

  const token = (await cookies()).get("pocket_hr_session")?.value;
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return { status: 401 };
  try {
    const response = await fetch(pocketHrOrigin + "/api/pocket-hr-session", {
      headers: { cookie: "pocket_hr_session=" + token },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 401 || response.status === 403) return { status: response.status };
    if (!response.ok) return { status: 503 };
    const principal = await response.json();
    return principal?.role === "Admin"
      ? { mode: "supabase", origin, key, geminiKey: process.env.GEMINI_API_KEY, requestOrigin }
      : { status: 403 };
  } catch {
    return { status: 503 };
  }
}

export function knowledgeStore(access: Exclude<Access, { status: number }>) {
  const store = access.mode === "supabase" ? supabaseKnowledge(access) : {
    async list(search: Search, limit: number) {
      const literal = search.q.replaceAll("*", "").replace(/[\\%_]/g, "\\$&");
      return previewDatabase().prepare(`
        SELECT CAST(id AS TEXT) AS id, title, text, category, language
        FROM preview_knowledge
        WHERE session_id = ? AND active = 1 AND title LIKE ? ESCAPE '\\' AND (? IS NULL OR category = ?)
        ORDER BY preview_knowledge.id DESC LIMIT ? OFFSET ?
      `).all(access.sessionId, `%${literal}%`, search.category ?? null, search.category ?? null, limit, search.offset)
        .map((row): Entry => ({
          id: String(row.id), title: String(row.title), text: String(row.text), category: String(row.category), language: String(row.language),
        }));
    },
    async add(input: Omit<EntryInput, "target"> & { category: string }) {
      previewDatabase().prepare(`
        INSERT INTO preview_knowledge (session_id, title, text, category, language)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (session_id, title, text, category, language) DO UPDATE SET active = 1
      `).run(access.sessionId, input.title, input.text, input.category, input.language);
    },
    async remove(id: string) {
      return Number(previewDatabase().prepare("UPDATE preview_knowledge SET active = 0 WHERE session_id = ? AND id = ? AND active = 1")
        .run(access.sessionId, id).changes) === 1;
    },
  };

  return {
    async list(search: Search) {
      const rows = await store.list(search, pageSize + 1);
      return { entries: rows.slice(0, pageSize), more: rows.length > pageSize };
    },
    add(input: EntryInput) {
      return store.add({ ...input, category: categories[input.target] });
    },
    remove: store.remove,
  };
}
