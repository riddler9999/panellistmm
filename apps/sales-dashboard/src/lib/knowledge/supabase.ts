import { createHash } from "node:crypto";
import type { Entry, EntryInput, Search } from "./types";

const model = "gemini-embedding-001";
const dimensions = 1536;
const projection = "id::text,title,chunk_text,category,language,answer_text";
type Row = { id: string; title: string | null; chunk_text: string; category: string | null; language: string | null; answer_text?: string | null };
type Config = { origin: string; key: string; geminiKey?: string; openRouterKey?: string; embeddingProvider?: string };
type Document = Omit<EntryInput, "target"> & { category: string };

function entry(row: Row): Entry {
  if (typeof row.id !== "string" || !/^\d+$/.test(row.id) || typeof row.chunk_text !== "string") {
    throw new Error("kb_storage_unavailable");
  }
  return { id: row.id, title: row.title ?? "Untitled", text: row.chunk_text, category: row.category ?? "", language: row.language ?? "", answer: row.answer_text ?? undefined };
}

export function sourceHash(input: Document) {
  return createHash("sha256").update(JSON.stringify([input.title, input.category, input.language, input.text])).digest("hex");
}

export function supabaseKnowledge(config: Config, send = fetch) {
  async function rows(query: URLSearchParams, method = "GET", body?: unknown) {
    const response = await send(`${config.origin}/rest/v1/hr_kb?${query}`, {
      method,
      headers: {
        apikey: config.key,
        ...(config.key.startsWith("sb_secret_") ? {} : { Authorization: "Bearer " + config.key }),
        "Content-Type": "application/json",
        Prefer: method === "POST" ? "resolution=merge-duplicates,return=representation" : "return=representation",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("kb_storage_unavailable");
    const result: unknown = await response.json();
    if (!Array.isArray(result)) throw new Error("kb_storage_unavailable");
    return result as Row[];
  }

  function filters(select = projection) {
    return new URLSearchParams({ select, is_active: "eq.true", superseded_by: "is.null", embedding_version: "eq." + model });
  }

  async function embed(text: string) {
    const useOpenRouter = config.embeddingProvider === "openrouter";
    const key = useOpenRouter ? config.openRouterKey : config.geminiKey;
    if (!key) throw new Error("kb_embedding_unavailable");
    try {
      const url = useOpenRouter ? "https://openrouter.ai/api/v1/embeddings"
        : `https://generativelanguage.googleapis.com/v1beta/models/${model}:embedContent`;
      const credentials: Record<string, string> = useOpenRouter ? { Authorization: "Bearer " + key }
        : { "x-goog-api-key": key };
      const body = useOpenRouter ? {
        model: "google/" + model, input: text, dimensions, encoding_format: "float", input_type: "search_document",
      } : {
        model: "models/" + model,
        content: { parts: [{ text }] },
        taskType: "RETRIEVAL_DOCUMENT",
        outputDimensionality: dimensions,
      };
      const response = await send(url, {
        method: "POST",
        headers: { ...credentials, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw new Error("embed_failed");
      const result = await response.json();
      if (useOpenRouter && (result.model !== "google/" + model && result.model !== model ||
          !Array.isArray(result.data) || result.data.length !== 1 || result.data[0]?.index !== 0)) {
        throw new Error("invalid_embedding");
      }
      const values: unknown = useOpenRouter ? result.data[0].embedding : result.embedding?.values;
      if (!Array.isArray(values) || values.length !== dimensions ||
          values.some(value => typeof value !== "number" || !Number.isFinite(value))) throw new Error("invalid_embedding");
      const norm = Math.hypot(...values);
      if (!Number.isFinite(norm) || norm < 1e-12) throw new Error("invalid_embedding");
      return JSON.stringify(values.map(value => Number((value / norm).toFixed(7))));
    } catch {
      throw new Error("kb_embedding_unavailable");
    }
  }

  return {
    async list(search: Search, limit: number) {
      const query = filters();
      query.set("order", "id.desc");
      query.set("offset", String(search.offset));
      query.set("limit", String(limit));
      if (search.category) query.set("category", "eq." + search.category);
      if (search.q) {
        // PostgREST reserves * as a wildcard alias in LIKE filters.
        const literal = search.q.replaceAll("*", "").replace(/[\\%_]/g, "\\$&");
        if (literal) query.set("title", `ilike.%${literal}%`);
      }
      return (await rows(query)).map(entry);
    },
    async add(input: Document) {
      const sourceId = "contextnote:dashboard:" + sourceHash(input);
      const chunkHash = createHash("sha256").update(input.text).digest("hex");
      const lookup = filters();
      lookup.set("source_id", "eq." + sourceId);
      lookup.set("chunk_hash", "eq." + chunkHash);
      if ((await rows(lookup)).length) return;
      const embedding = await embed(input.text);
      const insert = new URLSearchParams({ select: projection, on_conflict: "source_id,chunk_hash" });
      const inserted = await rows(insert, "POST", {
        source_id: sourceId, source_version: "1", embedding_version: model, pipeline_version: "dashboard-kb-v1",
        source_type: "contextnote", title: input.title, category: input.category, language: input.language,
        scope: "generic", chunk_text: input.text, chunk_hash: chunkHash, priority: 0, embedding, is_active: true,
      });
      if (!inserted.length && !(await rows(lookup)).length) throw new Error("kb_storage_unavailable");
    },
    async remove(id: string) {
      if (!/^\d{1,19}$/.test(id) || BigInt(id) < BigInt(1) || BigInt(id) > BigInt("9223372036854775807")) return false;
      const query = filters("id::text");
      query.set("id", "eq." + id);
      return (await rows(query, "DELETE")).length === 1;
    },
  };
}
