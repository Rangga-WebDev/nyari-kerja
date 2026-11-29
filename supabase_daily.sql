-- Jalankan setelah supabase_schema.sql. Aman dijalankan ulang pada proyek yang sudah berisi data.
begin;
alter table public.user_preferences
  add column if not exists watches jsonb not null default '[]' check (jsonb_typeof(watches)='array' and jsonb_array_length(watches)<=8),
  add column if not exists home_country text not null default 'Indonesia',
  add column if not exists time_zone text not null default 'Asia/Jakarta',
  add column if not exists strict_salary boolean not null default false,
  add column if not exists daily_email boolean not null default false,
  add column if not exists deadline_email boolean not null default false,
  add column if not exists digest_hour integer not null default 8 check (digest_hour between 0 and 23);
alter table public.jobs
  add column if not exists published_at timestamptz,
  add column if not exists published_on date,
  add column if not exists deadline_at timestamptz,
  add column if not exists deadline_on date,
  add column if not exists expires_at timestamptz,
  add column if not exists radar_key text,
  add column if not exists source_links jsonb not null default '[]',
  add column if not exists decision text not null default 'new' check (decision in ('new','saved','skipped')),
  add column if not exists seen_at timestamptz,
  add column if not exists manual_applied_at timestamptz,
  add column if not exists reminder_on date,
  add column if not exists reminded_for date,
  add column if not exists digest_at timestamptz,
  add column if not exists audit_key text,
  add column if not exists audit_engine text not null default '',
  add column if not exists audit_resume_id uuid,
  add column if not exists audit_lock uuid,
  add column if not exists audit_lock_until timestamptz;
create index if not exists idx_jobs_radar_key on public.jobs(user_id,radar_key);
create index if not exists idx_jobs_daily on public.jobs(user_id,decision,created_at desc);
alter table public.agent_runs add column if not exists run_kind text check (run_kind in ('scan','manual','audit'));

-- Serialize overlapping dashboard/worker scans per owner. Only listing metadata is refreshed.
create or replace function public.sync_radar_jobs(owner_id uuid, items jsonb)
returns table(job_id uuid, is_new boolean)
language plpgsql security invoker set search_path='' as $$
declare j jsonb; links jsonb; old public.jobs%rowtype; same_source boolean;
begin
  if owner_id is null or (auth.uid() is distinct from owner_id and coalesce(auth.role(),'') <> 'service_role') then
    raise exception 'Akun tidak cocok' using errcode='42501';
  end if;
  if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items)>100 then raise exception 'Batch radar tidak valid'; end if;
  perform pg_advisory_xact_lock(hashtextextended(owner_id::text,0));
  for j in select value from jsonb_array_elements(items) loop
    links=coalesce(j->'source_links',jsonb_build_array(jsonb_build_object('source_name',j->>'source_name','external_url',j->>'external_url')));
    select p.* into old from public.jobs p where p.user_id=owner_id and
      (p.external_url in (select l->>'external_url' from jsonb_array_elements(links) l)
       or (p.radar_key=j->>'radar_key' and
           (not exists(select 1 from jsonb_array_elements(p.source_links) l where l->>'source_name'=j->>'source_name')
            or exists(select 1 from jsonb_array_elements(p.source_links) l where l->>'external_url'=j->>'external_url'))))
      order by (p.external_url=j->>'external_url') desc,p.created_at,p.id limit 1;
    if old.id is null then
      insert into public.jobs(user_id,source_name,external_url,title,company,location,work_mode,salary_text,description,hr_email,
        published_at,published_on,deadline_at,deadline_on,expires_at,radar_key,source_links)
      values(owner_id,j->>'source_name',j->>'external_url',j->>'title',j->>'company',j->>'location',j->>'work_mode',
        j->>'salary_text',j->>'description',coalesce(j->>'hr_email',''),(j->>'published_at')::timestamptz,
        (j->>'published_on')::date,(j->>'deadline_at')::timestamptz,(j->>'deadline_on')::date,(j->>'expires_at')::timestamptz,j->>'radar_key',links) returning id into job_id;
      is_new=true;
    else
      same_source=old.external_url=j->>'external_url';
      update public.jobs set radar_key=case when same_source then j->>'radar_key' else coalesce(old.radar_key,j->>'radar_key') end,
        source_links=(select jsonb_agg(distinct l) from jsonb_array_elements(
          old.source_links||jsonb_build_array(jsonb_build_object('source_name',old.source_name,'external_url',old.external_url))||links) l),
        published_at=least(old.published_at,(j->>'published_at')::timestamptz),
        published_on=least(old.published_on,(j->>'published_on')::date),
        deadline_at=case when same_source then (j->>'deadline_at')::timestamptz else coalesce(old.deadline_at,(j->>'deadline_at')::timestamptz) end,
        deadline_on=case when same_source then (j->>'deadline_on')::date else coalesce(old.deadline_on,(j->>'deadline_on')::date) end,
        expires_at=case when same_source then (j->>'expires_at')::timestamptz else old.expires_at end,
        title=case when same_source then j->>'title' else old.title end,
        company=case when same_source then j->>'company' else old.company end,
        description=case when same_source then j->>'description' else old.description end,
        work_mode=case when same_source then j->>'work_mode' else old.work_mode end,
        location=case when same_source then j->>'location' else old.location end,
        salary_text=case when same_source then j->>'salary_text' else old.salary_text end
        where id=old.id and user_id=owner_id;
      job_id=old.id; is_new=false;
    end if;
    return next;
  end loop;
end; $$;
revoke all on function public.sync_radar_jobs(uuid,jsonb) from public, anon;
grant execute on function public.sync_radar_jobs(uuid,jsonb) to authenticated, service_role;

create or replace function public.claim_daily_audit(target uuid, fingerprint text, token uuid)
returns text language plpgsql security invoker set search_path='' as $$
declare row_data public.jobs%rowtype;
begin
  if fingerprint is null or fingerprint !~ '^[0-9a-f]{64}$' or token is null then raise exception 'Parameter audit tidak valid'; end if;
  select * into row_data from public.jobs where id=target and user_id=auth.uid() for update;
  if not found then raise exception 'Lowongan tidak ditemukan' using errcode='42501'; end if;
  if row_data.audit_key=fingerprint and row_data.match_score is not null then return 'cached'; end if;
  if row_data.audit_lock_until>now() then return 'busy'; end if;
  update public.jobs set audit_lock=token,audit_lock_until=now()+interval '2 minutes' where id=target and user_id=auth.uid();
  return 'claimed';
end; $$;
revoke all on function public.claim_daily_audit(uuid,text,uuid) from public, anon;
grant execute on function public.claim_daily_audit(uuid,text,uuid) to authenticated;

-- The personal worker exclusively owns the outbox; a stable payload is reused on retry.
create table if not exists public.daily_digest_runs(
  user_id uuid not null references auth.users(id) on delete cascade, local_day date not null,
  payload jsonb not null, created_at timestamptz not null default now(), sent_at timestamptz,
  primary key(user_id,local_day)
);
alter table public.daily_digest_runs enable row level security;
revoke all on public.daily_digest_runs from public, anon, authenticated;
grant select,insert,update on public.daily_digest_runs to service_role;
create or replace function public.finish_daily_digest(owner_id uuid, send_day date)
returns void language plpgsql security invoker set search_path='' as $$
declare packet jsonb;
begin
  update public.daily_digest_runs set sent_at=now() where user_id=owner_id and local_day=send_day and sent_at is null
    returning payload into packet;
  if packet is null then return; end if;
  update public.jobs set digest_at=now() where user_id=owner_id and id in
    (select x::uuid from jsonb_array_elements_text(packet->'jobs') x);
  update public.jobs j set reminded_for=(r->>'day')::date from jsonb_array_elements(packet->'reminders') r
    where j.user_id=owner_id and j.id=(r->>'id')::uuid;
end; $$;
revoke all on function public.finish_daily_digest(uuid,date) from public, anon, authenticated;
grant execute on function public.finish_daily_digest(uuid,date) to service_role;

-- Autopilot 3 agen: rincian skor, kuota harian Agen 3 yang atomik, dan klaim jadwal harian.
alter table public.user_preferences
  add column if not exists ai_budget integer not null default 5 check (ai_budget between 0 and 10),
  add column if not exists autopilot_daily boolean not null default false;
alter table public.jobs add column if not exists match_parts jsonb;
alter table public.applications
  add column if not exists agent_day date,
  add column if not exists agent_slot integer check (agent_slot between 1 and 50),
  add column if not exists provider_ref text not null default '';
create unique index if not exists idx_applications_agent_slot on public.applications(user_id,agent_day,agent_slot) where agent_slot is not null;

-- Only cards still waiting in "Ditemukan Scout" are written; locked or skipped cards keep the user's state.
create or replace function public.save_audits(owner_id uuid, items jsonb)
returns integer language plpgsql security invoker set search_path='' as $$
declare changed integer;
begin
  if owner_id is null or (auth.uid() is distinct from owner_id and coalesce(auth.role(),'') <> 'service_role') then
    raise exception 'Akun tidak cocok' using errcode='42501';
  end if;
  if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items)>100 then raise exception 'Batch audit tidak valid'; end if;
  update public.jobs j set match_score=x.match_score,consultant_verdict=x.consultant_verdict,consultant_summary=x.consultant_summary,
    matched_skills=x.matched_skills,missing_skills=x.missing_skills,cv_tips=x.cv_tips,match_parts=x.match_parts,
    audit_key=x.audit_key,audit_engine=x.audit_engine,audit_resume_id=x.audit_resume_id,
    kanban_status=case when x.qualified then 'qualified' else 'scouted' end,updated_at=now()
  from jsonb_to_recordset(items) as x(id uuid,match_score integer,consultant_verdict text,consultant_summary text,matched_skills text[],
    missing_skills text[],cv_tips text,match_parts jsonb,audit_key text,audit_engine text,audit_resume_id uuid,qualified boolean)
  where j.id=x.id and j.user_id=owner_id and j.kanban_status='scouted' and j.decision<>'skipped'
    and (j.audit_lock_until is null or j.audit_lock_until<now());
  get diagnostics changed=row_count;
  return changed;
end; $$;
revoke all on function public.save_audits(uuid,jsonb) from public, anon;
grant execute on function public.save_audits(uuid,jsonb) to authenticated, service_role;

create table if not exists public.autopilot_days(
  user_id uuid not null references auth.users(id) on delete cascade, local_day date not null,
  created_at timestamptz not null default now(), primary key(user_id,local_day)
);
alter table public.autopilot_days enable row level security;
revoke all on public.autopilot_days from public, anon, authenticated;
grant select,insert on public.autopilot_days to service_role;
commit;
