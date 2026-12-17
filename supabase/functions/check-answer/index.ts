import { createClient } from "npm:@supabase/supabase-js@2.120.1";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...cors, "Content-Type": "application/json" },
});

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return reply({ error: "Sign-in required" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const secret = Deno.env.get("SUPABASE_SECRET_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !secret) return reply({ error: "Server configuration is incomplete" }, 500);

  const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const token = authorization.slice("Bearer ".length);
  const { data: authData, error: authError } = await admin.auth.getUser(token);
  const user = authData.user;
  if (authError || !user?.email) return reply({ error: "Sign-in required" }, 401);

  const email = user.email?.toLowerCase();
  const { data: allowed, error: allowError } = await admin.from("approved_emails")
    .select("email").eq("email", email).eq("is_active", true).maybeSingle();
  if (allowError || !allowed) return reply({ error: "This Gmail is not approved for G8" }, 403);

  let input: { question_id?: string; selected_answer?: unknown };
  try { input = await req.json(); } catch { return reply({ error: "Invalid request" }, 400); }
  if (typeof input.question_id !== "string" || input.question_id.length > 120 || input.selected_answer === undefined) {
    return reply({ error: "Choose an answer first" }, 400);
  }

  const { data: question, error: questionError } = await admin.from("questions")
    .select("id, question_type, question, status").eq("id", input.question_id).eq("status", "published").maybeSingle();
  if (questionError || !question) return reply({ error: "Question not found" }, 404);
  const { data: keys, error: keyError } = await admin.rpc("g8_get_question_answer", { q_id: question.id });
  const key = keys?.[0];
  if (keyError || !key) return reply({ error: "Answer key is not ready" }, 503);

  let correct = false;
  if (question.question_type === "MSQ" && Array.isArray(key.answer) && Array.isArray(input.selected_answer)) {
    const expected = [...new Set(key.answer.map(Number))].sort((a, b) => a - b);
    const actual = [...new Set(input.selected_answer.map(Number))].sort((a, b) => a - b);
    correct = expected.length === actual.length && expected.every((v, i) => v === actual[i]);
  } else if (question.question_type === "NAT") {
    const expected = Number(key.answer);
    const actual = Number(input.selected_answer);
    correct = Number.isFinite(expected) && Number.isFinite(actual) && Math.abs(expected - actual) <= Number(key.numeric_tolerance ?? 0);
  } else {
    correct = Number(input.selected_answer) === Number(key.answer);
  }

  const prior = await admin.from("user_progress").select("attempts")
    .eq("user_id", user.id).eq("question_id", question.id).maybeSingle();
  const attempts = (prior.data?.attempts ?? 0) + 1;
  const updatedAt = new Date().toISOString();
  const { error: progressError } = await admin.from("user_progress").upsert({
    user_id: user.id,
    question_id: question.id,
    selected_answer: input.selected_answer,
    is_correct: correct,
    attempts,
    updated_at: updatedAt,
  }, { onConflict: "user_id,question_id" });
  if (progressError) return reply({ error: "Could not save progress" }, 500);

  const fallbackAnswer = question.question_type === "MSQ" && Array.isArray(key.answer)
    ? key.answer.map((n: number) => String.fromCharCode(65 + Number(n))).join(", ")
    : question.question_type === "MCQ"
    ? String.fromCharCode(65 + Number(key.answer))
    : String(key.answer);
  let explanation = key.explanation ?? "";
  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  if (geminiKey) {
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: `Give a brief, accurate explanation (2-4 sentences) for this verified GATE ${question.question_type} PYQ. Do not alter the answer. Question: ${question.question}. Correct answer: ${fallbackAnswer}. Stored explanation: ${explanation}` }] }], generationConfig: { temperature: 0.2, maxOutputTokens: 180 } })
      });
      if (response.ok) { const result = await response.json(); explanation = result.candidates?.[0]?.content?.parts?.map((p: {text?:string})=>p.text||"").join("").trim() || explanation; }
    } catch { /* Keep the verified stored explanation if Gemini is unavailable. */ }
  }
  return reply({
    correct,
    attempts,
    updated_at: updatedAt,
    display_answer: key.display_answer ?? fallbackAnswer,
    explanation,
  });
});
