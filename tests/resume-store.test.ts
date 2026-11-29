import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { reviewCurrentCV, saveCorrection } from "../src/lib/resumeStore";
import { defaultPrefs, type StoredProfile } from "../src/types/career";
import { parseProfile } from "../src/lib/matchingEngine";
import { profileFacts } from "../src/lib/cvCoach";
import { Problem } from "../src/lib/supabaseServer";

test("CV tersimpan bisa ditinjau tanpa unggah ulang; cache dan koreksi mengikuti versi serta pemilik",async t=>{
  const prev=process.env.GEMINI_API_KEY;delete process.env.GEMINI_API_KEY;
  t.after(()=>{if(prev!==undefined)process.env.GEMINI_API_KEY=prev;});
  const uid=crypto.randomUUID(),id=crypto.randomUUID();
  const raw="Riwayat Kerja: Mengelola 40 berkas permohonan setiap hari memakai Excel.\nPendidikan: D3 Administrasi";
  const legacy=parseProfile("Keahlian: Excel");
  let stored:StoredProfile=legacy,rawReads=0,writes=0;
  const db=createClient("https://database.example.invalid","fixture-only",{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{fetch:async(input,init)=>{
      const req=new Request(input,init),url=new URL(req.url),q=url.searchParams;
      assert.equal(url.host,"database.example.invalid");assert.equal(q.get("user_id"),`eq.${uid}`);
      assert.doesNotMatch(req.url,/Excel|berkas|Administrasi/);
      if(url.pathname.endsWith("/user_preferences"))return Response.json(req.headers.get("accept")?.includes("vnd.pgrst.object")?defaultPrefs:[defaultPrefs]);
      assert.ok(url.pathname.endsWith("/resumes"));
      if(req.method==="GET"){
        assert.equal(q.get("is_active"),"eq.true");
        if(q.get("select")==="raw_text"){assert.equal(q.get("id"),`eq.${id}`);rawReads++;return Response.json({raw_text:raw});}
        const row={id,file_name:"CV lama",file_path:"",parsed_profile:structuredClone(stored)};
        return Response.json(req.headers.get("accept")?.includes("vnd.pgrst.object")?row:[row]);
      }
      assert.equal(req.method,"PATCH");assert.equal(q.get("id"),`eq.${id}`);
      const patch=await req.json();assert.deepEqual(Object.keys(patch),["parsed_profile"]);
      if(q.get("parsed_profile->>_rev")!==(stored._rev?`eq.${stored._rev}`:"is.null"))return Response.json([]);
      writes++;stored=patch.parsed_profile;return Response.json([{id}]);
    }},
  });
  const ctx={uid,db},cmd={action:"review-cv",resumeId:id,consent:true,target:"Administrasi"};
  await assert.rejects(reviewCurrentCV(ctx,{...cmd,consent:false}),/mengizinkan/);assert.equal(writes,0);
  const results=await Promise.allSettled([reviewCurrentCV(ctx,cmd),reviewCurrentCV(ctx,cmd)]);
  assert.equal(results.filter(r=>r.status==="fulfilled"&&r.value.count===1).length,1);
  assert.equal(rawReads,1);assert.deepEqual(profileFacts(stored),legacy);assert.match(stored._review!.suggested.experience[0],/40 berkas/);
  const cached=await reviewCurrentCV(ctx,cmd);assert.equal(cached.count,0);assert.equal(rawReads,1);
  await assert.rejects(saveCorrection(ctx,{resumeId:id,revision:null,profile:legacy}),(e:unknown)=>e instanceof Problem&&e.status===409);
  const edit={...legacy,experience:["Mencatat 12 permohonan memakai Excel."]};
  await saveCorrection(ctx,{resumeId:id,revision:stored._rev,profile:edit});
  const afterEdit=()=>structuredClone(stored);
  assert.deepEqual(stored.experience,edit.experience);assert.equal(afterEdit()._review,undefined);
  await reviewCurrentCV(ctx,cmd);assert.equal(rawReads,1);
  assert.deepEqual(afterEdit()._review?.suggested.experience,edit.experience);
});
