import test from "node:test";
import assert from "node:assert/strict";
import { generate } from "../src/lib/geminiClient";

test("katalog tanpa CV, hasil JSON valid, fallback HTTP dan cache pemilihan model",async t=>{
  const previous=process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY="test-fixture-not-a-key";
  t.after(()=>{if(previous === undefined)delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=previous;});
  const calls:string[]=[];
  t.mock.method(globalThis,"fetch",async (address:URL|string,options:RequestInit)=>{
    const u=new URL(address);assert.equal(u.hostname,"generativelanguage.googleapis.com");calls.push(u.pathname);
    if(u.pathname.endsWith("/models")) {
      assert.equal(options.body,undefined);
      return Response.json({models:["gemini-3.8-flash-lite-tts","gemini-3.5-flash-lite","gemini-3.1-flash-lite"].map(id=>({name:`models/${id}`,supportedGenerationMethods:["generateContent"]}))});
    }
    if(u.pathname.includes("3.5-flash-lite")) return new Response(null,{status:429});
    assert.ok(u.pathname.endsWith("gemini-3.1-flash-lite:generateContent"));
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify("hasil uji")}]}}]});
  });
  const invoke=()=>generate("Tes",{posisi:"Contoh"},{type:"STRING"},(x):x is string=>typeof x==="string","lokal");
  const first=await invoke(),second=await invoke();
  assert.equal(first.engine,"gemini-3.1-flash-lite");assert.equal(second.value,"hasil uji");
  assert.match(first.note,/tidak tercantum/);assert.match(first.note,/HTTP 429/);
  assert.equal(calls.filter(s=>s.endsWith("/models")).length,1);assert.equal(calls.length,5);
  delete process.env.GEMINI_API_KEY;
  assert.equal((await invoke()).engine,"mesin lokal");assert.equal(calls.length,5);
});
