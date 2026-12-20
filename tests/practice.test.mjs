import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createContext, runInContext } from "node:vm";
import { randomUUID } from "node:crypto";

test("overview, submission, navigation, drafts and saved answers", async () => {
  const source = await readFile(new URL("../practice.js", import.meta.url), "utf8");
  const elements = new Map(), calls = [];
  const element = selector => {
    if(!elements.has(selector)) elements.set(selector, {value:selector==="#question-search"?"":"all",hidden:false,disabled:false,style:{},
      classList:{add(){},remove(){}},setAttribute(){},focus(){},addEventListener(){}});
    return elements.get(selector);
  };
  const context = createContext({
    $:element, $$:()=>[], esc:String, toast(){}, renderStats(){}, crypto:{randomUUID},
    document:{addEventListener(){}}, window:{confirm:()=>false},
    db:{functions:{invoke:async(_,{body})=>{
      calls.push(body);
      if(body.action==="explore") return {data:{text:"Tutor explanation"}};
      return {data:{status:"correct",answer:body.selected_answer ?? 1,display_answer:"B",attempts:1,updated_at:"now"}};
    }}},
  });
  runInContext(`let bank=[],progress={},questions=[],index=0;` + source, context);
  const run = code => runInContext(code, context);
  run(`bank=[{id:"a",question:"First",question_type:"MCQ",options:["A","B"],subject:"Math"},
    {id:"b",question:"Second",question_type:"TEXT",options:[],subject:"Math"}]; refreshQuestions();`);
  assert.equal(run("questions.length"),2);
  run("openQuestion(0); draft=1;");
  assert.match(element("#question-card").innerHTML,/id="prev-question" disabled/);
  await run("submitAnswer()");
  assert.equal(run('questionStatus("a")'),"correct");
  assert.equal(calls.filter(c=>c.action==="explore").length,0);
  run("openQuestion(1); draft='unsaved'; openQuestion(0);");
  assert.equal(run("index"),1);
  context.window.confirm=()=>true;
  run("openQuestion(0)");
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(run("draft"),1);
  assert.equal(run("submitted"),true);
  assert.ok(calls.some(c=>c.action==="restore" && c.question_id==="a"));
  run("openQuestion(1)");
  assert.match(element("#question-card").innerHTML,/id="next-question" disabled/);
  run("showOverview()");
  assert.equal(run("solving"),false);
  run('tutorHistories.set("a",{messages:[],busy:false,error:"",pending:null})');
  await run('requestTutor("a",null)');
  await run('requestTutor("a","Why?")');
  assert.equal(run('tutorHistories.get("a").messages.length'),3);
  assert.equal(calls.filter(c=>c.action==="explore")[1].history[1].text,"Why?");
});
