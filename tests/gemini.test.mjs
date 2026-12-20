import test from "node:test";
import assert from "node:assert/strict";
import { createGeminiClient, GeminiError } from "../supabase/functions/check-answer/gemini.mjs";
const getEnv = name => name === "GEMINI_API_KEY" ? "test-secret" : undefined;
test("Gemini sends server authentication and reads text without thought parts", async () => {
  const gemini = createGeminiClient({ getEnv, fetchImpl: async (url, request) => {
    assert.ok(url.includes("gemini-3.5-flash-lite:generateContent"));
    assert.ok(!url.includes("test-secret"));
    assert.equal(request.headers["x-goog-api-key"], "test-secret");
    assert.equal(JSON.parse(request.body).generationConfig.responseMimeType, "application/json");
    return Response.json({candidates: [{content: {parts: [{thought: true, text: "private"}, {text: '{"status":"correct"}'}]}}]});
  }});
  assert.equal(await gemini("instruction", [], true), '{"status":"correct"}');
});
test("Gemini reports missing keys, quota, invalid responses and network failures", async () => {
  await assert.rejects(createGeminiClient({getEnv: () => undefined})("", []), GeminiError);
  for (const fetchImpl of [
    async () => new Response("", {status: 429}),
    async () => Response.json({candidates: []}),
    async () => new Response("invalid json"),
    async () => { throw new Error("offline"); },
  ]) await assert.rejects(createGeminiClient({getEnv, fetchImpl})("", []), GeminiError);
});
