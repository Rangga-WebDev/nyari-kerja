set role authenticated;
set app.uid='00000000-0000-4000-8000-000000000001';
do $$
declare u uuid=auth.uid(); first_id uuid; second_id uuid; was_new boolean;
  a jsonb='{"external_url":"https://example.org/a","source_name":"A","title":"Analis","company":"Contoh","location":"Indonesia","work_mode":"Hybrid","salary_text":"Tidak dicantumkan","description":"Analis data","radar_key":"contoh|analis|indonesia|hybrid"}';
  b jsonb; j public.jobs%rowtype;
begin
  select job_id,is_new into first_id,was_new from public.sync_radar_jobs(u,jsonb_build_array(a));
  if was_new or first_id is null then raise exception 'kartu lama digandakan'; end if;
  update public.jobs set decision='saved',seen_at=now() where id=first_id;
  b=a||'{"source_name":"B","external_url":"https://example.org/b","published_at":"2026-01-03T00:00:00Z"}';
  select job_id,is_new into second_id,was_new from public.sync_radar_jobs(u,jsonb_build_array(b));
  if second_id<>first_id or was_new then raise exception 'sindikasi tidak disatukan'; end if;
  perform public.sync_radar_jobs(u,jsonb_build_array(b));
  select * into j from public.jobs where id=first_id;
  if jsonb_array_length(j.source_links)<>2 or j.decision<>'saved' or j.kanban_status<>'interview' or j.user_notes<>'Jangan hapus' or j.seen_at is null then raise exception 'state atau sumber hilang'; end if;
  b=a||'{"external_url":"https://example.org/separate-id"}';
  select job_id,is_new into second_id,was_new from public.sync_radar_jobs(u,jsonb_build_array(b));
  if second_id=first_id or not was_new then raise exception 'dua requisition dari portal yang sama tercampur'; end if;
  if public.claim_daily_audit(first_id,repeat('a',64),gen_random_uuid())<>'claimed' then raise exception 'gagal memesan audit'; end if;
  if public.claim_daily_audit(first_id,repeat('a',64),gen_random_uuid())<>'busy' then raise exception 'audit bersamaan tidak diblokir'; end if;
  update public.jobs set audit_key=repeat('a',64),match_score=80,audit_lock=null,audit_lock_until=null where id=first_id;
  if public.claim_daily_audit(first_id,repeat('a',64),gen_random_uuid())<>'cached' then raise exception 'cache tidak terpakai'; end if;
  if public.claim_daily_audit(first_id,repeat('b',64),gen_random_uuid())<>'claimed' then raise exception 'perubahan CV/iklan tidak dibaca'; end if;
  begin
    perform public.sync_radar_jobs('00000000-0000-4000-8000-000000000002',jsonb_build_array(a));
    raise exception 'sinkronisasi lintas akun diizinkan';
  exception when insufficient_privilege then null; end;
  if has_table_privilege('authenticated','public.daily_digest_runs','INSERT') then raise exception 'outbox bisa dimanipulasi klien'; end if;
end; $$;
set app.uid='00000000-0000-4000-8000-000000000001';
do $$
declare u uuid=auth.uid(); j uuid; k uuid; item jsonb;
begin
  insert into public.jobs(user_id,title,company,external_url) values(u,'Penulis','Contoh','https://example.org/audit') returning id into j;
  insert into public.jobs(user_id,title,company,external_url,decision) values(u,'Lewat','Contoh','https://example.org/skip','skipped') returning id into k;
  item=jsonb_build_object('id',j,'match_score',82,'consultant_verdict','Sangat Cocok','consultant_summary','Ringkas','matched_skills',jsonb_build_array('SQL'),
    'missing_skills','[]'::jsonb,'cv_tips','Tips','match_parts',jsonb_build_object('skill',90),'audit_key',repeat('c',64),'audit_engine','mesin lokal','audit_resume_id',null,'qualified',true);
  if public.save_audits(u,jsonb_build_array(item,item||jsonb_build_object('id',k)))<>1 then raise exception 'save_audits menulis kartu yang salah'; end if;
  if not exists(select from public.jobs where id=j and kanban_status='qualified' and match_parts->>'skill'='90' and matched_skills=array['SQL']) then raise exception 'audit batch tidak tersimpan'; end if;
  if exists(select from public.jobs where id=k and match_score is not null) then raise exception 'kartu dilewati ikut dinilai'; end if;
  if public.save_audits(u,jsonb_build_array(item))<>0 then raise exception 'kartu yang sudah lolos ditulis ulang'; end if;
  update public.jobs set kanban_status='scouted',audit_lock_until=now()+interval '1 minute' where id=j;
  if public.save_audits(u,jsonb_build_array(item))<>0 then raise exception 'audit yang dikunci ditimpa'; end if;
  begin
    perform public.save_audits('00000000-0000-4000-8000-000000000002',jsonb_build_array(item));
    raise exception 'audit lintas akun diizinkan';
  exception when insufficient_privilege then null; end;
  insert into public.applications(user_id,job_id,agent_day,agent_slot) values(u,j,'2026-01-05',1);
  begin
    insert into public.applications(user_id,job_id,agent_day,agent_slot) values(u,k,'2026-01-05',1);
    raise exception 'slot kuota harian ganda diterima';
  exception when unique_violation then null; end;
  if has_table_privilege('authenticated','public.autopilot_days','INSERT') then raise exception 'klaim autopilot bisa dibuat klien'; end if;
end; $$;
set app.uid='00000000-0000-4000-8000-000000000002';
do $$begin if exists(select from public.jobs) then raise exception 'RLS gagal'; end if;end;$$;
reset role;set role service_role;
do $$
declare owner_id uuid='00000000-0000-4000-8000-000000000001'; j uuid; day date='2026-01-05';
begin
  select id into j from public.jobs where external_url='https://example.org/a';
  insert into public.daily_digest_runs(user_id,local_day,payload) values(owner_id,day,jsonb_build_object('jobs',jsonb_build_array(j),'reminders',jsonb_build_array(jsonb_build_object('id',j,'day',day))));
  perform public.finish_daily_digest(owner_id,day);
  perform public.finish_daily_digest(owner_id,day);
  if not exists(select from public.jobs where id=j and digest_at is not null and reminded_for=day) then raise exception 'finalisasi outbox gagal'; end if;
end; $$;
