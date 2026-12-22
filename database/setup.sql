-- Manthana: database setup. Safe to run again: it never deletes data.
-- Every table is closed to browsers. The website can only call the mt_t_* (teacher) and mt_s_* (student) functions,
-- and answer keys leave the server only when a student is allowed to see them.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.mt_teachers(uid uuid primary key references auth.users(id) on delete cascade, name text not null default 'Teacher');
create table if not exists public.mt_subjects(
  id uuid primary key default gen_random_uuid(), owner uuid not null references public.mt_teachers(uid) on delete cascade,
  name text not null, code text not null default '', join_code text not null unique, outcomes jsonb not null default '[]',
  roster_only boolean not null default false, archived boolean not null default false, created_at timestamptz not null default now());
create table if not exists public.mt_students(
  id uuid primary key default gen_random_uuid(), owner uuid not null references public.mt_teachers(uid) on delete cascade,
  usn text not null, name text not null, pin_hash text, fails int not null default 0, locked_until timestamptz, seen_at timestamptz, unique(owner,usn));
create table if not exists public.mt_enrol(subject_id uuid references public.mt_subjects(id) on delete cascade, student_id uuid references public.mt_students(id) on delete cascade, primary key(subject_id,student_id));
create table if not exists public.mt_tokens(hash text primary key, student_id uuid not null references public.mt_students(id) on delete cascade, expires timestamptz not null);
create table if not exists public.mt_acts(
  id uuid primary key default gen_random_uuid(), subject_id uuid not null references public.mt_subjects(id) on delete cascade,
  kind text not null check(kind in('test','video','sim','board','cards')), title text not null, intro text not null default '', topic text not null default '',
  body jsonb not null default '{}', questions jsonb not null default '[]', settings jsonb not null default '{}',
  opens_at timestamptz, closes_at timestamptz, published boolean not null default false, created_at timestamptz not null default now());
create table if not exists public.mt_tries(
  id uuid primary key default gen_random_uuid(), act_id uuid not null references public.mt_acts(id) on delete cascade, student_id uuid not null references public.mt_students(id) on delete cascade,
  n int not null, qs jsonb not null default '[]', ans jsonb not null default '{}', state jsonb not null default '{}', away int not null default 0, reflect text,
  started_at timestamptz not null default now(), deadline timestamptz, submitted_at timestamptz, score numeric, max numeric, pending boolean not null default false, unique(act_id,student_id,n));
create table if not exists public.mt_posts(id uuid primary key default gen_random_uuid(), act_id uuid not null references public.mt_acts(id) on delete cascade, student_id uuid not null references public.mt_students(id) on delete cascade, text text not null, hidden boolean not null default false, at timestamptz not null default now());
create table if not exists public.mt_votes(post_id uuid references public.mt_posts(id) on delete cascade, student_id uuid references public.mt_students(id) on delete cascade, primary key(post_id,student_id));
create table if not exists public.mt_live(id uuid primary key default gen_random_uuid(), subject_id uuid not null references public.mt_subjects(id) on delete cascade, title text not null default 'Live class',
  phase text not null default 'wait' check(phase in('wait','ask','talk','show','end')), seq int not null default 0, round int not null default 1, step jsonb, log jsonb not null default '[]', at timestamptz not null default now(), created_at timestamptz not null default now());
create table if not exists public.mt_live_in(live_id uuid references public.mt_live(id) on delete cascade, student_id uuid references public.mt_students(id) on delete cascade, lost boolean not null default false, seen timestamptz not null default now(), primary key(live_id,student_id));
create table if not exists public.mt_live_ans(live_id uuid references public.mt_live(id) on delete cascade, seq int, round int, student_id uuid references public.mt_students(id) on delete cascade, a jsonb, p numeric, pts int not null default 0, at timestamptz not null default now(), primary key(live_id,seq,round,student_id));
create index if not exists mt_tries_student on public.mt_tries(student_id);
create index if not exists mt_acts_subject on public.mt_acts(subject_id);
create index if not exists mt_enrol_student on public.mt_enrol(student_id);
create index if not exists mt_posts_act on public.mt_posts(act_id);
create index if not exists mt_posts_student on public.mt_posts(student_id);
create index if not exists mt_votes_student on public.mt_votes(student_id);
create index if not exists mt_live_subject on public.mt_live(subject_id);
create index if not exists mt_live_in_student on public.mt_live_in(student_id);
create index if not exists mt_live_ans_student on public.mt_live_ans(student_id);
create index if not exists mt_subjects_owner on public.mt_subjects(owner);
create index if not exists mt_tokens_student on public.mt_tokens(student_id);

do $$ declare t text; begin
  foreach t in array array['mt_teachers','mt_subjects','mt_students','mt_enrol','mt_tokens','mt_acts','mt_tries','mt_posts','mt_votes','mt_live','mt_live_in','mt_live_ans'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop; end $$;

-- ---------------------------------------------------------------- helpers (not callable from the website)
create or replace function public.mt_me() returns uuid language plpgsql stable security definer set search_path=public,extensions,pg_temp as $$
begin if auth.uid() is null or not exists(select 1 from mt_teachers where uid=auth.uid()) then raise exception 'This login is not a teacher account here.'; end if; return auth.uid(); end $$;

create or replace function public.mt_own(p_subject uuid) returns void language plpgsql stable security definer set search_path=public,extensions,pg_temp as $$
begin if not exists(select 1 from mt_subjects where id=p_subject and owner=mt_me()) then raise exception 'That subject was not found.'; end if; end $$;

create or replace function public.mt_stu(p_token text) returns uuid language plpgsql volatile security definer set search_path=public,extensions,pg_temp as $$
declare v uuid; begin
  select student_id into v from mt_tokens where hash=encode(digest(coalesce(p_token,''),'sha256'),'hex') and expires>now();
  if v is null then raise exception 'signed_out'; end if;
  update mt_students set seen_at=now() where id=v and (seen_at is null or seen_at<now()-interval '1 minute');
  return v; end $$;

create or replace function public.mt_norm(t text) returns text language sql immutable set search_path=pg_temp as $$ select regexp_replace(regexp_replace(lower(btrim(coalesce(t,''))),'\s+',' ','g'),'[.;,]+$','') $$;

-- fraction right, 0 to 1. Null means the teacher marks it.
create or replace function public.mt_mark(q jsonb, a jsonb) returns numeric language plpgsql immutable set search_path=public,pg_temp as $$
declare k text:=q->>'type'; n int; r int; w int; x double precision; begin
  if a is null or jsonb_typeof(a)='null' then return 0; end if;
  if k='open' then return null; end if;
  if k in('mcq','tf') then return case when a=q->'ans' then 1 else 0 end; end if;
  if k='multi' then
    if jsonb_typeof(a)<>'array' then return 0; end if;
    n:=jsonb_array_length(q->'ans'); if n=0 then return 0; end if;
    select count(distinct e) filter(where q->'ans' @> jsonb_build_array(e)), count(distinct e) filter(where not q->'ans' @> jsonb_build_array(e)) into r,w from jsonb_array_elements(a) e;
    return round(greatest(0,(r-w)::numeric/n),4); end if;
  if k='num' then
    if (a#>>'{}') !~ '^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d{1,3})?\s*$' then return 0; end if;
    x:=(a#>>'{}')::double precision;
    return case when abs(x-(q->>'ans')::double precision) <= coalesce((q->>'tol')::double precision,0)+1e-9*greatest(1,abs((q->>'ans')::double precision)) then 1 else 0 end; end if;
  if k='text' then return case when exists(select 1 from regexp_split_to_table(q->>'ans','\|') s where mt_norm(s)<>'' and mt_norm(s)=mt_norm(a#>>'{}')) then 1 else 0 end; end if;
  if k='match' then
    n:=jsonb_array_length(q->'pairs'); if n=0 or jsonb_typeof(a)<>'array' then return 0; end if;
    select count(*) into r from generate_series(0,n-1) i where a->>i = q->'pairs'->i->>1; return round(r::numeric/n,4); end if;
  if k='order' then
    n:=jsonb_array_length(q->'items'); if n=0 or jsonb_typeof(a)<>'array' then return 0; end if;
    select count(*) into r from generate_series(0,n-1) i where a->>i = q->'items'->>i; return round(r::numeric/n,4); end if;
  return 0; end $$;

-- a question without its answer
create or replace function public.mt_pub(q jsonb, seed text) returns jsonb language sql stable set search_path=public,pg_temp as $$
  select (q - 'ans' - 'tol' - 'why' - 'pairs' - 'items' - 'next')
    || case when q->>'type'='match' then jsonb_build_object('left',(select jsonb_agg(p->0 order by o) from jsonb_array_elements(q->'pairs') with ordinality t(p,o)),'right',(select jsonb_agg(p->1 order by md5(seed||(p->>1)||o)) from jsonb_array_elements(q->'pairs') with ordinality t(p,o)))
            when q->>'type'='order' then jsonb_build_object('items',(select jsonb_agg(p order by md5(seed||(p#>>'{}')||o)) from jsonb_array_elements(q->'items') with ordinality t(p,o))) else '{}'::jsonb end $$;
create or replace function public.mt_key(q jsonb) returns jsonb language sql immutable set search_path=pg_temp as $$
  select jsonb_strip_nulls(jsonb_build_object('ans',q->'ans','tol',q->'tol','why',q->'why','pairs',q->'pairs','items',q->'items')) $$;
create or replace function public.mt_qn(p_act uuid, p_qid text) returns jsonb language sql stable set search_path=public,pg_temp as $$ select q from mt_acts, jsonb_array_elements(questions) q where id=p_act and q->>'id'=p_qid limit 1 $$;

create or replace function public.mt_total(p_try uuid) returns void language plpgsql security definer set search_path=public,extensions,pg_temp as $$
begin update mt_tries t set
  max=(select coalesce(sum((q->>'marks')::numeric),0) from mt_acts a, jsonb_array_elements(a.questions) q where a.id=t.act_id and t.qs ? (q->>'id')),
  score=(select coalesce(sum((v->>'p')::numeric),0) from jsonb_each(t.ans) e(k,v) where t.qs ? k),
  pending=exists(select 1 from jsonb_each(t.ans) e(k,v) where t.qs ? k and v->>'p' is null)
  where id=p_try; end $$;

create or replace function public.mt_overdue(p_subject uuid) returns void language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare r record; begin
  for r in update mt_tries t set submitted_at=t.deadline from mt_acts a where a.id=t.act_id and a.subject_id=p_subject and t.submitted_at is null and t.deadline<now()-interval '20 seconds' returning t.id loop perform mt_total(r.id); end loop; end $$;

create or replace function public.mt_review(p_try uuid) returns jsonb language plpgsql stable security definer set search_path=public,extensions,pg_temp as $$
declare t mt_tries; a mt_acts; f text; ok boolean; begin
  select * into t from mt_tries where id=p_try; select * into a from mt_acts where id=t.act_id;
  f:=coalesce(a.settings->>'feedback','end');
  ok:= f in('instant','end') or (a.closes_at is not null and a.closes_at<now());
  return jsonb_build_object('id',t.id,'act_id',a.id,'kind',a.kind,'title',a.title,'n',t.n,'score',t.score,'max',t.max,'pending',t.pending,'reflect',t.reflect,'open',ok,'closes_at',a.closes_at,
    'questions',case when ok then (select coalesce(jsonb_agg(mt_pub(q,t.id::text)||jsonb_build_object('key',mt_key(q),'mine',t.ans->(q->>'id')) order by o),'[]') from jsonb_array_elements_text(t.qs) with ordinality x(qid,o) join lateral (select mt_qn(a.id,x.qid) q) z on z.q is not null) else '[]'::jsonb end); end $$;

-- ---------------------------------------------------------------- teacher
create or replace function public.mt_t_home() returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare me uuid:=mt_me(); begin
  return jsonb_build_object('now',now(),'name',(select name from mt_teachers where uid=me),'subjects',(select coalesce(jsonb_agg(to_jsonb(s)||jsonb_build_object(
    'students',(select count(*) from mt_enrol e where e.subject_id=s.id),'acts',(select count(*) from mt_acts a where a.subject_id=s.id),
    'live',(select l.id from mt_live l where l.subject_id=s.id and l.phase<>'end' order by created_at desc limit 1)) order by s.archived,s.created_at),'[]') from mt_subjects s where owner=me)); end $$;

create or replace function public.mt_t_subject_save(p jsonb) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare me uuid:=mt_me(); v uuid:=nullif(p->>'id','')::uuid; c text; begin
  if btrim(coalesce(p->>'name',''))='' then raise exception 'Give the subject a name.'; end if;
  if v is null then
    loop select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789',1+get_byte(b,i)%31,1),'') into c from (select gen_random_bytes(6) b) z, generate_series(0,5) i; exit when not exists(select 1 from mt_subjects where join_code=c); end loop;
    insert into mt_subjects(owner,name,code,join_code,outcomes,roster_only) values(me,left(p->>'name',120),left(coalesce(p->>'code',''),30),c,coalesce(p->'outcomes','[]'),coalesce((p->>'roster_only')::boolean,false)) returning id into v;
  else perform mt_own(v);
    update mt_subjects set name=left(p->>'name',120),code=left(coalesce(p->>'code',''),30),outcomes=coalesce(p->'outcomes',outcomes),roster_only=coalesce((p->>'roster_only')::boolean,roster_only),archived=coalesce((p->>'archived')::boolean,archived) where id=v;
  end if; return (select to_jsonb(s) from mt_subjects s where id=v); end $$;

create or replace function public.mt_t_subject(p_id uuid) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
begin perform mt_own(p_id); perform mt_overdue(p_id);
  return jsonb_build_object('now',now(),'subject',(select to_jsonb(s) from mt_subjects s where id=p_id),
   'students',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'usn',s.usn,'name',s.name,'joined',s.pin_hash is not null,'seen_at',s.seen_at) order by s.usn),'[]') from mt_enrol e join mt_students s on s.id=e.student_id where e.subject_id=p_id),
   'acts',(select coalesce(jsonb_agg(to_jsonb(a)||jsonb_build_object('posts',(select count(*) from mt_posts where act_id=a.id),'posters',(select coalesce(jsonb_agg(distinct student_id),'[]') from mt_posts where act_id=a.id)) order by a.created_at desc),'[]') from mt_acts a where a.subject_id=p_id),
   'tries',(select coalesce(jsonb_agg(to_jsonb(t) order by t.started_at),'[]') from mt_tries t join mt_acts a on a.id=t.act_id join mt_enrol e on e.student_id=t.student_id and e.subject_id=p_id where a.subject_id=p_id),
   'lives',(select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'title',l.title,'phase',l.phase,'created_at',l.created_at,'steps',jsonb_array_length(l.log),'joined',(select count(*) from mt_live_in where live_id=l.id)) order by l.created_at desc),'[]') from mt_live l where l.subject_id=p_id)); end $$;

create or replace function public.mt_t_roster(p_subject uuid, p_rows jsonb) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare me uuid:=mt_me(); r jsonb; u text; v uuid; n int:=0; begin perform mt_own(p_subject);
  if jsonb_array_length(p_rows)>500 then raise exception 'Add at most 500 students at a time.'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    u:=upper(regexp_replace(coalesce(r->>'usn',''),'[^A-Za-z0-9]','','g')); continue when length(u)<2 or length(u)>20;
    insert into mt_students(owner,usn,name) values(me,u,left(coalesce(nullif(btrim(r->>'name'),''),u),80)) on conflict(owner,usn) do update set name=excluded.name returning id into v;
    insert into mt_enrol values(p_subject,v) on conflict do nothing; n:=n+1;
  end loop; return jsonb_build_object('added',n); end $$;

create or replace function public.mt_t_student(p_subject uuid, p_student uuid, p_do text) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
begin perform mt_own(p_subject);
  if not exists(select 1 from mt_enrol where subject_id=p_subject and student_id=p_student) then raise exception 'That student was not found.'; end if;
  if p_do='reset' then update mt_students set pin_hash=null,fails=0,locked_until=null where id=p_student; delete from mt_tokens where student_id=p_student;
  elsif p_do='remove' then delete from mt_enrol where subject_id=p_subject and student_id=p_student; end if;
  return '{"ok":true}'; end $$;

create or replace function public.mt_t_act_save(p jsonb) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v uuid:=nullif(p->>'id','')::uuid; s uuid; t record; e record; q jsonb; m numeric; begin
  if btrim(coalesce(p->>'title',''))='' then raise exception 'Give the activity a title.'; end if;
  if length(p::text)>6000000 then raise exception 'This activity is too large. Use fewer or smaller pictures.'; end if;
  if v is null then s:=(p->>'subject_id')::uuid; perform mt_own(s);
    insert into mt_acts(subject_id,kind,title) values(s,p->>'kind',left(p->>'title',160)) returning id into v;
  else select subject_id into s from mt_acts where id=v; perform mt_own(s); end if;
  update mt_acts set title=left(p->>'title',160),intro=left(coalesce(p->>'intro',''),4000),topic=left(coalesce(p->>'topic',''),80),body=coalesce(p->'body','{}'),questions=coalesce(p->'questions','[]'),settings=coalesce(p->'settings','{}'),
    opens_at=nullif(p->>'opens_at','')::timestamptz,closes_at=nullif(p->>'closes_at','')::timestamptz,published=coalesce((p->>'published')::boolean,false) where id=v;
  -- a corrected key re-marks everyone who has already answered; hand-marked answers are left alone
  for t in select id,ans from mt_tries where act_id=v loop
    for e in select key,value from jsonb_each(t.ans) loop q:=mt_qn(v,e.key); continue when q is null or q->>'type'='open';
      m:=mt_mark(q,e.value->'a'); update mt_tries set ans=jsonb_set(ans,array[e.key,'p'],to_jsonb(round(m*coalesce((q->>'marks')::numeric,1),2))) where id=t.id; end loop;
    if (select submitted_at from mt_tries where id=t.id) is not null then perform mt_total(t.id); end if;
  end loop;
  return (select to_jsonb(a) from mt_acts a where id=v); end $$;

create or replace function public.mt_t_act_del(p_id uuid) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
begin perform mt_own((select subject_id from mt_acts where id=p_id)); delete from mt_acts where id=p_id; return '{"ok":true}'; end $$;

create or replace function public.mt_t_grade(p_try uuid, p_qid text, p_pts numeric, p_note text) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare a uuid; m numeric; begin select act_id into a from mt_tries where id=p_try; perform mt_own((select subject_id from mt_acts where id=a));
  m:=coalesce((mt_qn(a,p_qid)->>'marks')::numeric,0);
  if p_pts is null or p_pts<0 or p_pts>m then raise exception 'Marks must be between 0 and %.',m; end if;
  update mt_tries set ans=jsonb_set(ans,array[p_qid],coalesce(ans->p_qid,'{"a":null}')||jsonb_build_object('p',p_pts,'note',left(coalesce(p_note,''),1000))) where id=p_try;
  if (select submitted_at from mt_tries where id=p_try) is not null then perform mt_total(p_try); end if;
  return (select to_jsonb(t) from mt_tries t where id=p_try); end $$;

create or replace function public.mt_t_board(p_act uuid) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
begin perform mt_own((select subject_id from mt_acts where id=p_act));
  return (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'text',p.text,'hidden',p.hidden,'at',p.at,'name',s.name,'usn',s.usn,'votes',(select count(*) from mt_votes where post_id=p.id)) order by p.at desc),'[]') from mt_posts p join mt_students s on s.id=p.student_id where p.act_id=p_act); end $$;
create or replace function public.mt_t_hide(p_post uuid, p_hidden boolean) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
begin perform mt_own((select a.subject_id from mt_posts p join mt_acts a on a.id=p.act_id where p.id=p_post)); update mt_posts set hidden=p_hidden where id=p_post; return '{"ok":true}'; end $$;

create or replace function public.mt_t_live_new(p_subject uuid, p_title text) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v uuid; begin perform mt_own(p_subject); update mt_live set phase='end' where subject_id=p_subject and phase<>'end';
  insert into mt_live(subject_id,title) values(p_subject,left(coalesce(nullif(btrim(p_title),''),'Live class'),120)) returning id into v; return jsonb_build_object('id',v); end $$;
create or replace function public.mt_t_live(p_id uuid) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare l mt_live; begin select * into l from mt_live where id=p_id; perform mt_own(l.subject_id);
  return jsonb_build_object('now',now(),'live',to_jsonb(l),'subject',(select jsonb_build_object('id',id,'name',name,'code',code,'join_code',join_code) from mt_subjects where id=l.subject_id),
   'joined',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'usn',s.usn,'name',s.name,'lost',i.lost,'pts',(select coalesce(sum(pts),0) from mt_live_ans x where x.live_id=p_id and x.student_id=s.id)) order by s.usn),'[]') from mt_live_in i join mt_students s on s.id=i.student_id where i.live_id=p_id),
   'answers',(select coalesce(jsonb_agg(jsonb_build_object('s',student_id,'round',round,'a',a,'p',p) order by at),'[]') from mt_live_ans where live_id=p_id and seq=l.seq)); end $$;
create or replace function public.mt_t_live_do(p_id uuid, p_do text, p_step jsonb default null) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
begin perform mt_own((select subject_id from mt_live where id=p_id));
  if p_do='ask' then update mt_live set seq=seq+1,round=1,step=p_step,log=log||jsonb_build_array(p_step),phase='ask',at=now() where id=p_id and phase<>'end'; update mt_live_in set lost=false where live_id=p_id;
  elsif p_do='revote' then update mt_live set round=2,phase='ask',at=now() where id=p_id and phase in('talk','ask');
  elsif p_do in('talk','show','wait','end') then update mt_live set phase=p_do,at=now() where id=p_id and phase<>'end'; end if;
  return mt_t_live(p_id); end $$;
create or replace function public.mt_t_live_report(p_id uuid) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare l mt_live; begin select * into l from mt_live where id=p_id; perform mt_own(l.subject_id);
  return jsonb_build_object('live',to_jsonb(l),'joined',mt_t_live(p_id)->'joined','answers',(select coalesce(jsonb_agg(jsonb_build_object('s',student_id,'seq',seq,'round',round,'a',a,'p',p) order by at),'[]') from mt_live_ans where live_id=p_id)); end $$;

-- ---------------------------------------------------------------- student
create or replace function public.mt_s_join(p_code text, p_usn text, p_name text, p_pin text) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare c mt_subjects; s mt_students; u text:=upper(regexp_replace(coalesce(p_usn,''),'[^A-Za-z0-9]','','g')); k text; begin
  select * into c from mt_subjects where join_code=upper(regexp_replace(coalesce(p_code,''),'\s','','g')) and not archived;
  if c.id is null then return '{"error":"No class has that code. Check it with your teacher."}'; end if;
  if length(u)<2 or length(u)>20 then return '{"error":"Enter your USN or roll number."}'; end if;
  if coalesce(p_pin,'') !~ '^\d{4,6}$' then return '{"error":"Your PIN must be 4 to 6 digits."}'; end if;
  select * into s from mt_students where owner=c.owner and usn=u for update;
  if s.id is not null and s.locked_until>now() then return '{"error":"Too many wrong PINs. Try again in 10 minutes, or ask your teacher to reset your PIN."}'; end if;
  if s.id is not null and s.pin_hash is not null and crypt(p_pin,s.pin_hash)<>s.pin_hash then
    update mt_students set fails=case when fails>=4 then 0 else fails+1 end, locked_until=case when fails>=4 then now()+interval '10 minutes' end where id=s.id;
    return '{"error":"That PIN does not match this USN. If you forgot it, ask your teacher to reset it."}'; end if;
  if c.roster_only and (s.id is null or not exists(select 1 from mt_enrol where subject_id=c.id and student_id=s.id)) then return '{"error":"Your USN is not on this class list. Ask your teacher to add you."}'; end if;
  if s.id is null then
    if btrim(coalesce(p_name,''))='' then return '{"error":"Enter your name too, as this is your first time here.","need":"name"}'; end if;
    insert into mt_students(owner,usn,name,pin_hash) values(c.owner,u,left(btrim(p_name),80),crypt(p_pin,gen_salt('bf',8))) returning * into s;
  elsif s.pin_hash is null then update mt_students set pin_hash=crypt(p_pin,gen_salt('bf',8)) where id=s.id; end if;
  update mt_students set fails=0,locked_until=null,seen_at=now() where id=s.id;
  insert into mt_enrol values(c.id,s.id) on conflict do nothing;
  delete from mt_tokens where expires<now();
  k:=encode(gen_random_bytes(24),'hex'); insert into mt_tokens values(encode(digest(k,'sha256'),'hex'),s.id,now()+interval '180 days');
  return jsonb_build_object('token',k,'subject_id',c.id); end $$;

create or replace function public.mt_s_out(p_token text) returns jsonb language sql security definer set search_path=public,extensions,pg_temp as $$ delete from mt_tokens where hash=encode(digest(coalesce(p_token,''),'sha256'),'hex'); select '{"ok":true}'::jsonb $$;

create or replace function public.mt_s_home(p_token text) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v uuid:=mt_stu(p_token); r record; begin
  for r in select subject_id from mt_enrol where student_id=v loop perform mt_overdue(r.subject_id); end loop;
  return jsonb_build_object('now',now(),'student',(select jsonb_build_object('id',id,'usn',usn,'name',name) from mt_students where id=v),
   'subjects',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'code',c.code,'outcomes',c.outcomes,
     'live',(select jsonb_build_object('id',l.id,'title',l.title) from mt_live l where l.subject_id=c.id and l.phase<>'end' and l.created_at>now()-interval '12 hours' order by l.created_at desc limit 1),
     'acts',(select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'kind',a.kind,'title',a.title,'intro',a.intro,'topic',a.topic,'opens_at',a.opens_at,'closes_at',a.closes_at,'settings',a.settings,'created_at',a.created_at,
        'nq',jsonb_array_length(a.questions),'posted',exists(select 1 from mt_posts where act_id=a.id and student_id=v),
        'tries',(select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'n',t.n,'submitted_at',t.submitted_at,'score',case when coalesce(a.settings->>'feedback','end')<>'closed' or a.closes_at<now() then t.score end,'max',t.max,'pending',t.pending) order by t.n),'[]') from mt_tries t where t.act_id=a.id and t.student_id=v)) order by a.created_at desc),'[]')
        from mt_acts a where a.subject_id=c.id and a.published)) order by c.created_at),'[]') from mt_enrol e join mt_subjects c on c.id=e.subject_id where e.student_id=v and not c.archived)); end $$;

create or replace function public.mt_act_for(p_student uuid, p_act uuid) returns mt_acts language plpgsql stable security definer set search_path=public,extensions,pg_temp as $$
declare a mt_acts; begin select x.* into a from mt_acts x join mt_enrol e on e.subject_id=x.subject_id and e.student_id=p_student where x.id=p_act and x.published;
  if a.id is null then raise exception 'That activity is not available.'; end if;
  if a.opens_at>now() then raise exception 'This has not opened yet.'; end if; return a; end $$;

create or replace function public.mt_s_open(p_token text, p_act uuid) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v uuid:=mt_stu(p_token); a mt_acts:=mt_act_for(v,p_act); t mt_tries; c int; lim int; mins numeric; pk int; ids jsonb; inst boolean; begin
  perform 1 from mt_students where id=v for update; perform mt_overdue(a.subject_id);
  select * into t from mt_tries where act_id=a.id and student_id=v and submitted_at is null order by n desc limit 1;
  if t.id is null then
    if a.closes_at<now() then raise exception 'This closed on %.',to_char(a.closes_at at time zone 'Asia/Kolkata','DD Mon, HH12:MI AM'); end if;
    select count(*) into c from mt_tries where act_id=a.id and student_id=v; lim:=coalesce((a.settings->>'attempts')::int,1);
    if lim>0 and c>=lim then raise exception 'You have used all your attempts.'; end if;
    pk:=coalesce((a.settings->>'pick')::int,0);
    if a.kind in('video') then select coalesce(jsonb_agg(q->>'id' order by (q->>'at')::numeric),'[]') into ids from jsonb_array_elements(a.questions) q;
    elsif pk>0 or coalesce((a.settings->>'shuffle')::boolean,false) then select coalesce(jsonb_agg(i),'[]') into ids from (select q->>'id' i from jsonb_array_elements(a.questions) q order by random() limit case when pk>0 then pk end) z;
    else select coalesce(jsonb_agg(q->>'id' order by o),'[]') into ids from jsonb_array_elements(a.questions) with ordinality z(q,o); end if;
    mins:=coalesce((a.settings->>'minutes')::numeric,0);
    insert into mt_tries(act_id,student_id,n,qs,deadline) values(a.id,v,c+1,ids,least(case when mins>0 then now()+mins*interval '1 minute' end,a.closes_at)) returning * into t;
  end if;
  inst:=coalesce(a.settings->>'feedback','end')='instant';
  return jsonb_build_object('now',now(),'act',jsonb_build_object('id',a.id,'kind',a.kind,'title',a.title,'intro',a.intro,'topic',a.topic,'body',a.body,'settings',a.settings),
   'try',jsonb_build_object('id',t.id,'n',t.n,'deadline',t.deadline,'state',t.state),
   'questions',(select coalesce(jsonb_agg(mt_pub(z.q,t.id::text)||jsonb_build_object('mine',case when inst then t.ans->x.qid else (t.ans->x.qid)-'p' end)||case when inst and t.ans ? x.qid then jsonb_build_object('key',mt_key(z.q)) else '{}' end order by x.o),'[]') from jsonb_array_elements_text(t.qs) with ordinality x(qid,o) join lateral(select mt_qn(a.id,x.qid) q) z on z.q is not null)); end $$;

create or replace function public.mt_try_for(p_token text, p_try uuid) returns mt_tries language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v uuid:=mt_stu(p_token); t mt_tries; begin select * into t from mt_tries where id=p_try and student_id=v for update; if t.id is null then raise exception 'That attempt was not found.'; end if; return t; end $$;

create or replace function public.mt_s_answer(p_token text, p_try uuid, p_qid text, p_a jsonb, p_c int default null) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare t mt_tries:=mt_try_for(p_token,p_try); q jsonb; inst boolean; m numeric; e jsonb; begin
  if t.submitted_at is not null or t.deadline<now()-interval '10 seconds' then raise exception 'Time is over for this attempt.'; end if;
  if not t.qs ? p_qid then raise exception 'That question is not in this attempt.'; end if;
  if length(p_a::text)>12000 then raise exception 'That answer is too long.'; end if;
  q:=mt_qn(t.act_id,p_qid); select coalesce(settings->>'feedback','end')='instant' into inst from mt_acts where id=t.act_id;
  if inst and t.ans ? p_qid then e:=t.ans->p_qid;
  else m:=mt_mark(q,p_a); e:=jsonb_build_object('a',p_a,'c',p_c,'p',round(m*coalesce((q->>'marks')::numeric,1),2));
    update mt_tries set ans=ans||jsonb_build_object(p_qid,e) where id=t.id; end if;
  return case when inst then jsonb_build_object('mine',e,'key',mt_key(q)) else '{"saved":true}'::jsonb end; end $$;

create or replace function public.mt_s_state(p_token text, p_try uuid, p_state jsonb, p_away int default 0) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare t mt_tries:=mt_try_for(p_token,p_try); begin if t.submitted_at is null and length(coalesce(p_state,'{}')::text)<2000 then
  update mt_tries set state=state||coalesce(p_state,'{}'),away=away+greatest(0,least(coalesce(p_away,0),5)) where id=t.id; end if; return '{"ok":true}'; end $$;

create or replace function public.mt_s_submit(p_token text, p_try uuid) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare t mt_tries:=mt_try_for(p_token,p_try); begin
  if t.submitted_at is null then update mt_tries set submitted_at=least(now(),coalesce(deadline,now())) where id=t.id; perform mt_total(t.id); end if; return mt_s_review(p_token,p_try); end $$;
create or replace function public.mt_s_review(p_token text, p_try uuid) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare t mt_tries:=mt_try_for(p_token,p_try); r jsonb; begin if t.submitted_at is null then raise exception 'Submit this attempt first.'; end if;
  r:=mt_review(t.id); if not (r->>'open')::boolean then r:=r-'score'; end if; return r; end $$;
create or replace function public.mt_s_reflect(p_token text, p_try uuid, p_text text) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare t mt_tries:=mt_try_for(p_token,p_try); begin update mt_tries set reflect=left(p_text,1500) where id=t.id; return '{"ok":true}'; end $$;

create or replace function public.mt_s_board(p_token text, p_act uuid) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v uuid:=mt_stu(p_token); a mt_acts:=mt_act_for(v,p_act); begin
  return jsonb_build_object('now',now(),'act',jsonb_build_object('id',a.id,'title',a.title,'intro',a.intro,'closed',coalesce(a.closes_at<now(),false)),'posts',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'text',p.text,'at',p.at,'mine',p.student_id=v,'name',case when p.student_id=v then 'You' when coalesce((a.settings->>'anon')::boolean,true) then null else s.name end,
    'votes',(select count(*) from mt_votes where post_id=p.id),'voted',exists(select 1 from mt_votes where post_id=p.id and student_id=v)) order by p.at desc),'[]') from mt_posts p join mt_students s on s.id=p.student_id where p.act_id=a.id and not p.hidden)); end $$;
create or replace function public.mt_s_post(p_token text, p_act uuid, p_text text) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v uuid:=mt_stu(p_token); a mt_acts:=mt_act_for(v,p_act); begin
  if a.kind<>'board' or a.closes_at<now() then raise exception 'This board is closed.'; end if; if btrim(coalesce(p_text,''))='' then raise exception 'Write something first.'; end if;
  if (select count(*) from mt_posts where act_id=a.id and student_id=v)>=10 then raise exception 'You can add up to 10 notes on one board.'; end if;
  insert into mt_posts(act_id,student_id,text) values(a.id,v,left(btrim(p_text),600)); return mt_s_board(p_token,p_act); end $$;
create or replace function public.mt_s_vote(p_token text, p_post uuid) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v uuid:=mt_stu(p_token); a uuid; begin select act_id into a from mt_posts where id=p_post and not hidden and student_id<>v; perform mt_act_for(v,a);
  if exists(select 1 from mt_votes where post_id=p_post and student_id=v) then delete from mt_votes where post_id=p_post and student_id=v; else insert into mt_votes values(p_post,v) on conflict do nothing; end if; return mt_s_board(p_token,a); end $$;

create or replace function public.mt_live_for(p_student uuid, p_live uuid) returns mt_live language plpgsql stable security definer set search_path=public,extensions,pg_temp as $$
declare l mt_live; begin select x.* into l from mt_live x join mt_enrol e on e.subject_id=x.subject_id and e.student_id=p_student where x.id=p_live; if l.id is null then raise exception 'That live class was not found.'; end if; return l; end $$;
create or replace function public.mt_s_live(p_token text, p_live uuid) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v uuid:=mt_stu(p_token); l mt_live:=mt_live_for(v,p_live); mypts bigint; begin
  if l.phase<>'end' then insert into mt_live_in(live_id,student_id) values(l.id,v) on conflict(live_id,student_id) do update set seen=now() where mt_live_in.seen<now()-interval '20 seconds'; end if;
  select coalesce(sum(pts),0) into mypts from mt_live_ans where live_id=l.id and student_id=v;
  return jsonb_build_object('now',now(),'id',l.id,'title',l.title,'phase',l.phase,'seq',l.seq,'round',l.round,'at',l.at,'step',case when l.step is not null and l.phase in('ask','talk','show') then mt_pub(l.step,l.id::text||l.seq) end,
    'mine',(select a from mt_live_ans where live_id=l.id and seq=l.seq and round=l.round and student_id=v),'lost',(select lost from mt_live_in where live_id=l.id and student_id=v),'pts',mypts,
    'result',case when l.phase='show' then jsonb_build_object('key',mt_key(l.step),'p',(select p from mt_live_ans where live_id=l.id and seq=l.seq and round=l.round and student_id=v)) end,
    'rank',case when l.phase in('show','end') and mypts>0 then 1+(select count(*) from (select sum(pts) z from mt_live_ans where live_id=l.id group by student_id) r where r.z>mypts) end); end $$;
create or replace function public.mt_s_live_ans(p_token text, p_live uuid, p_seq int, p_round int, p_a jsonb) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v uuid:=mt_stu(p_token); l mt_live:=mt_live_for(v,p_live); m numeric; secs numeric; g int:=0; begin
  if l.phase<>'ask' or l.seq<>p_seq or l.round<>p_round then raise exception 'That question has closed.'; end if; secs:=coalesce((l.step->>'secs')::numeric,0);
  if secs>0 and l.at+(secs+2)*interval '1 second'<now() then raise exception 'Time is up for that question.'; end if; if length(p_a::text)>2000 then raise exception 'That answer is too long.'; end if;
  if l.step->>'type' in('mcq','multi','tf','num','text','match','order') then m:=mt_mark(l.step,p_a);
    if coalesce((l.step->>'game')::boolean,false) and m>0 then g:=round(m*(500+case when secs>0 then 500*greatest(0,1-extract(epoch from now()-l.at)/secs) else 500 end)); end if; end if;
  insert into mt_live_ans(live_id,seq,round,student_id,a,p,pts) values(l.id,l.seq,l.round,v,p_a,m,g) on conflict do nothing; return mt_s_live(p_token,p_live); end $$;
create or replace function public.mt_s_lost(p_token text, p_live uuid, p_on boolean) returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v uuid:=mt_stu(p_token); begin perform mt_live_for(v,p_live); update mt_live_in set lost=p_on where live_id=p_live and student_id=v; return '{"ok":true}'; end $$;

-- ---------------------------------------------------------------- who may call what
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'mt\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated',f.sig);
    if f.proname like 'mt\_t\_%' then execute format('grant execute on function %s to authenticated',f.sig);
    elsif f.proname like 'mt\_s\_%' then execute format('grant execute on function %s to anon, authenticated',f.sig); end if;
  end loop; end $$;

-- ---------------------------------------------------------------- teacher logins
-- Put your own login here (an account that already exists in Authentication > Users), then run it.
insert into public.mt_teachers(uid,name) select id,'Your name' from auth.users where lower(email) in('you@example.com') on conflict do nothing;
notify pgrst, 'reload schema';
