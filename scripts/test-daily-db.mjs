import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

// Only connect to a newly initialized loopback cluster, never to the configured app database.
const dir=mkdtempSync(path.join(tmpdir(),"karirpilot-radar-pg-")),data=path.join(dir,"data");
const pw=randomBytes(32).toString("hex"),pwfile=path.join(dir,"init-password");
writeFileSync(pwfile,pw,{mode:0o600});
const net=createServer();
await new Promise((ok,fail)=>net.once("error",fail).listen(0,"127.0.0.1",ok));
const port=String(net.address().port);await new Promise(ok=>net.close(ok));
const env={...process.env,PGHOST:"127.0.0.1",PGPORT:port,PGUSER:"radar_test",PGDATABASE:"postgres",PGPASSWORD:pw,PGOPTIONS:"",PGCLIENTENCODING:"UTF8"};
const command=bin=>process.env.PG_BIN?path.join(process.env.PG_BIN,bin+(process.platform==="win32"?".exe":"")):bin;
function run(bin,args,input) {
  const r=spawnSync(command(bin),args,{env,input,encoding:"utf8",timeout:70000,windowsHide:true});
  if(r.error||r.status!==0)throw new Error(`${bin}: ${r.error?.message??r.stderr??r.status}`);
}
const sql=input=>run("psql",["-X","-q","-v","ON_ERROR_STOP=1","-f","-"],input);
let server;
try {
  run("initdb",["-D",data,"-U","radar_test","--auth=scram-sha-256",`--pwfile=${pwfile}`,"--encoding=UTF8","--no-locale","--no-sync"]);
  const log=openSync(path.join(dir,"server.log"),"w");
  server=spawn(command("postgres"),["-D",data,"-h","127.0.0.1","-p",port],{env,stdio:["ignore",log,log],windowsHide:true});closeSync(log);
  for(let i=0;i<60;i++){
    await wait(250);
    if(server.exitCode!==null)throw new Error(readFileSync(path.join(dir,"server.log"),"utf8"));
    if(existsSync(path.join(data,"postmaster.pid")) && spawnSync(command("pg_isready"),["-t","1"],{env,stdio:"ignore"}).status===0)break;
  }
  sql(`create schema auth;create schema storage;create role anon;create role authenticated;create role service_role bypassrls;
    create table auth.users(id uuid primary key);create table storage.buckets(id text primary key,name text,public boolean);
    create table storage.objects(id uuid,bucket_id text,name text);
    create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('app.uid',true),'')::uuid$$;
    create function auth.role() returns text language sql as $$select current_user::text$$;
    grant usage on schema auth,public to authenticated, service_role;
    insert into auth.users values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');`);
  sql(readFileSync("supabase_schema.sql","utf8"));
  sql(`grant select,insert,update on public.jobs,public.user_preferences,public.applications to authenticated,service_role;
    insert into public.jobs(user_id,title,company,source_name,external_url,kanban_status,user_notes) values
    ('00000000-0000-4000-8000-000000000001','Analis','Contoh','A','https://example.org/a','interview','Jangan hapus');`);
  const migration=readFileSync("supabase_daily.sql","utf8");sql(migration);sql(migration);
  sql(readFileSync("tests/db/daily.sql","utf8"));console.log("Migrasi ulang, data lama, sinkronisasi RLS, dan outbox lulus pada PostgreSQL sementara.");
} finally {
  if(server && server.exitCode===null)run("pg_ctl",["-D",data,"-m","fast","-w","stop"]);
  rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:300});
}
