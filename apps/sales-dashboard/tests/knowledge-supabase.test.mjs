import assert from "node:assert/strict";
import { test } from "node:test";
import { supabaseKnowledge } from "../src/lib/knowledge/supabase.ts";

const origin = process.env.KB_TEST_POSTGREST;
const config = { origin: origin ?? "https://supabase.invalid", key: "local-test-key", geminiKey: "local-test-gemini" };
const input = { title: "Leave checklist", text: "Record the reviewer and decision.", category: "Artifact Knowledge / SOP Diagram", language: "en" };
const search = { q: "checklist", category: input.category, offset: 0 };

function geminiResponse(values) {
  return Response.json({ embedding: { values } });
}

test("Invalid embedding cannot write a knowledge row", async () => {
  const methods = [];
  const store = supabaseKnowledge(config, async (url, options) => {
    if (String(url).includes("generativelanguage.googleapis.com")) return geminiResponse([1, 2]);
    methods.push(options.method);
    return Response.json([]);
  });
  await assert.rejects(store.add(input), { message: "kb_embedding_unavailable" });
  assert.deepEqual(methods, ["GET"]);
  assert.equal(await store.remove("9223372036854775808"), false);
});

test("Gemini is the default even when an OpenRouter key is present", async () => {
  const calls = [];
  const store = supabaseKnowledge({ ...config, openRouterKey: "local-test-openrouter" }, async (url, options) => {
    const endpoint = new URL(url);
    calls.push(endpoint.hostname);
    if (endpoint.hostname === "generativelanguage.googleapis.com") {
      assert.equal(options.headers["x-goog-api-key"], config.geminiKey);
      return geminiResponse(Array(1536).fill(1));
    }
    assert.equal(endpoint.origin, config.origin);
    return Response.json(options.method === "POST" ? [{ id: "1" }] : []);
  });
  await store.add(input);
  const db = new URL(config.origin).hostname;
  assert.deepEqual(calls, [db, "generativelanguage.googleapis.com", db]);
});

test("OpenRouter indexes documents using the existing Gemini search model", async () => {
  const openRouterKey = "local-test-openrouter";
  const writes = [];
  const store = supabaseKnowledge({ ...config, embeddingProvider: "openrouter", openRouterKey }, async (url, options) => {
    const endpoint = new URL(url);
    if (endpoint.hostname === "openrouter.ai") {
      assert.equal(endpoint.pathname, "/api/v1/embeddings");
      assert.equal(options.headers.Authorization, "Bearer " + openRouterKey);
      assert.deepEqual(JSON.parse(options.body), {
        model: "google/gemini-embedding-001", input: input.text, dimensions: 1536,
        encoding_format: "float", input_type: "search_document",
      });
      return Response.json({
        model: "google/gemini-embedding-001",
        data: [{ index: 0, embedding: [3, 4, ...Array(1534).fill(0)] }],
      });
    }
    assert.equal(endpoint.origin, config.origin);
    if (options.method === "GET") return Response.json([]);
    assert.equal(options.method, "POST");
    writes.push(JSON.parse(options.body));
    return Response.json([{ id: "1" }]);
  });
  await store.add(input);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].embedding_version, "gemini-embedding-001");
  const vector = JSON.parse(writes[0].embedding);
  assert.equal(vector.length, 1536);
  assert.deepEqual(vector.slice(0, 3), [0.6, 0.8, 0]);
});

test("OpenRouter rejects embeddings returned by a different model", async () => {
  const store = supabaseKnowledge({ ...config, embeddingProvider: "openrouter", geminiKey: undefined, openRouterKey: "local-test-openrouter" }, async (url, options) => {
    if (String(url).startsWith("https://openrouter.ai/")) {
      return Response.json({
        model: "other/embedding-model",
        data: [{ index: 0, embedding: Array(1536).fill(1) }],
      });
    }
    assert.equal(options.method, "GET");
    return Response.json([]);
  });
  await assert.rejects(store.add(input), { message: "kb_embedding_unavailable" });
});

test("PostgREST permanently deletes only the selected knowledge row", { skip: !origin }, async () => {
  let embeds = 0;
  const transport = async (url, options) => {
    const endpoint = new URL(url);
    if (endpoint.hostname === "generativelanguage.googleapis.com") {
      const body = JSON.parse(options.body);
      assert.equal(body.taskType, "RETRIEVAL_DOCUMENT");
      assert.equal(body.outputDimensionality, 1536);
      assert.equal(body.content.parts[0].text, input.text);
      embeds += 1;
      return geminiResponse(Array(1536).fill(1));
    }
    assert.equal(endpoint.origin, origin);
    const local = endpoint.pathname.replace(/^\/rest\/v1/, "") + endpoint.search;
    return fetch(origin + local, { ...options, headers: {
      "Content-Type": "application/json", Prefer: options.headers.Prefer,
    } });
  };
  const store = supabaseKnowledge(config, transport);
  await Promise.all([store.add(input), store.add(input)]);
  const before = await store.list(search, 15);
  assert.equal(before.length, 1);
  assert.match(before[0].id, /^\d+$/);
  assert.equal(before[0].category, input.category);
  assert.equal(before[0].language, input.language);
  const embedCount = embeds;
  await store.add(input);
  assert.equal(embeds, embedCount);
  await store.add({ ...input, title: "Leave approval guide" });
  const [other] = await store.list({ ...search, q: "approval guide" }, 15);
  assert.equal(await store.remove(before[0].id), true);
  assert.equal(await store.remove(before[0].id), false);
  assert.deepEqual(await store.list(search, 15), []);
  const storedResponse = await fetch(origin + "/hr_kb?select=id::text,is_active,source_type,embedding_version&id=eq." + before[0].id);
  assert.deepEqual(await storedResponse.json(), []);
  assert.equal((await store.list({ ...search, q: "approval guide" }, 15))[0].id, other.id);
  await store.add(input);
  const [recreated] = await store.list(search, 15);
  assert.notEqual(recreated.id, before[0].id);
  assert.equal(await store.remove(recreated.id), true);
  assert.equal(await store.remove(other.id), true);
});
