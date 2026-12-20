import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import * as validation from "../supabase/functions/check-answer/validation.mjs";
import { createGeminiClient, GeminiError } from "../supabase/functions/check-answer/gemini.mjs";

async function setup({ type = "MCQ", key = {answer:1, numeric_tolerance:0}, cached = null, geminiFailure = false } = {}) {
  const source = stripTypeScriptTypes(await readFile(new URL("../supabase/functions/check-answer/index.ts", import.meta.url), "utf8"))
    .replace(/^import .*;$/gm, "");
  let handler, saved = null, calls = 0;
  const question = {id:"q1", question_type:type, question:"What is 2 + 2?", options:["3","4"], subject:"Math", topic:"Arithmetic", status:"published"};
  const admin = {
    auth: {getUser: async token => token === "valid" ? {data:{user:{id:"u1",email:"test@example.com",email_confirmed_at:"now"}}} : {data:{user:null},error:true}},
    from(table) {
      const query = {select(){return this},eq(){return this}, async maybeSingle(){
        if(table === "approved_emails") return {data:{email:"test@example.com"}};
        if(table === "questions") return {data:question};
        if(table === "user_progress") return {data:saved};
        throw new Error("Unexpected table");
      }};
      return query;
    },
    async rpc(name, args) {
      if(name === "g8_get_question_answer") return {data:key ? [key] : []};
      if(name === "g8_ai_cached") return {data:cached};
      if(name === "g8_record_attempt") {
        if(saved?.selected_answer.request_id !== args.p_answer.request_id) {
          saved = {selected_answer:args.p_answer,is_correct:args.p_correct,attempts:(saved?.attempts||0)+1,updated_at:"now"};
        }
        return {data:saved};
      }
      throw new Error("Unexpected RPC");
    },
  };
  const env = {SUPABASE_URL:"https://example.com",SUPABASE_SERVICE_ROLE_KEY:"server",GEMINI_API_KEY:"secret"};
  const getEnv = name => env[name];
  const makeClient = opts => createGeminiClient({...opts,fetchImpl:async () => {
    calls++;
    if(geminiFailure) throw new Error("offline");
    return Response.json({candidates:[{content:{parts:[{text: calls && !key ? '{"answer":"B. 4","explanation":"Two plus two is four."}' : '{"status":"correct","feedback":"Equivalent meaning."}' }]}}]});
  }});
  runInNewContext(source, { ...validation, GeminiError, createGeminiClient:makeClient, createClient:()=>admin,
    Deno:{env:{get:getEnv},serve:fn=>{handler=fn}}, Response, Request, AbortSignal, console });
  const send = async (body, token="valid") => {
    const res = await handler(new Request("https://example.com", {method:"POST",headers:{Authorization:"Bearer "+token},body:JSON.stringify(body)}));
    return {status:res.status,body:await res.json()};
  };
  return {send, calls:()=>calls, setType:type=>{question.question_type=type}};
}
test("authenticated submission, restoration, idempotency and explicit chat", async () => {
  const {send,calls} = await setup();
  assert.equal((await send({action:"restore",question_id:"q1"})).status,403);
  assert.equal((await send({action:"explore",question_id:"q1"})).status,403);
  assert.equal((await send({action:"submit",question_id:"q1"},"bad")).status,401);
  const submission = {action:"submit",question_id:"q1",selected_answer:0,request_id:"12345678-1234-1234-1234-123456789012"};
  const result = await send(submission);
  assert.equal(result.body.status,"incorrect");
  assert.equal(result.body.display_answer,"B");
  assert.equal(calls(),0);
  assert.equal((await send(submission)).body.attempts,1);
  assert.equal((await send({action:"restore",question_id:"q1"})).body.answer,0);
  assert.ok((await send({action:"explore",question_id:"q1"})).body.text);
  assert.equal((await send({action:"explore",question_id:"q1",history:[{role:"model",text:"Explanation"},{role:"user",text:"Why?"}]})).status,200);
  assert.equal(calls(),2);
});
test("text evaluation and missing keys preserve review status", async () => {
  const submission = {action:"submit",question_id:"q1",selected_answer:"four",request_id:"12345678-1234-1234-1234-123456789012"};
  const semantic = await setup({type:"TEXT",key:{answer:"4"}});
  assert.equal((await semantic.send(submission)).body.status,"correct");
  assert.equal(semantic.calls(),1);
  const unavailable = await setup({type:"TEXT",key:{answer:"4"},geminiFailure:true});
  assert.equal((await unavailable.send(submission)).body.status,"review");
  const missing = await setup({key:null});
  const suggested = await missing.send({...submission,selected_answer:0});
  assert.equal(suggested.body.status,"review");
  assert.equal(suggested.body.suggested_answer,"B. 4");
  assert.equal((await missing.send({action:"restore",question_id:"q1"})).body.suggested_explanation,"Two plus two is four.");
  assert.equal(missing.calls(),1);
  const offline = await setup({key:null,geminiFailure:true});
  assert.equal((await offline.send({...submission,selected_answer:0})).body.status,"review");
  const reviewed = await setup({key:null,cached:{answer:"B. 4",explanation:"Cross-checked reasoning."}});
  const cachedResult = await reviewed.send({...submission,selected_answer:0});
  assert.equal(cachedResult.body.status,"review");
  assert.equal(cachedResult.body.suggested_answer,"B. 4");
  assert.equal((await reviewed.send({action:"restore",question_id:"q1"})).body.suggested_explanation,"Cross-checked reasoning.");
  assert.equal(reviewed.calls(),0);
});
