-- الوظائف والصلاحيات لكل صفحة + كارت الموظف (حضور، سحب، خصم ومكافأة) + إشعارات بالاختيار.
-- بيتشغّل بعد 2026-12-23-cashier-customers.sql. إضافات بس، وينفع يتشغّل أكتر من مرة،
-- والكاشير القديم بيفضل شغال بنفس أسماء الدوال لحد ما الجديد ينزل.

-- ========== ١) الجداول ==========
-- مفاتيح الصفحات المعروفة
create or replace function public._pages() returns text[]
language sql immutable set search_path to 'public' as $$
  select array['sell','ord','move_recv','move_issue','move_ret','stock','all','prod','review','sup','cust','revs','fb',
    'exp','wd','rep','log','people','jobs','zones','set','notif']
$$;

-- الصلاحيات: صفحة معروفة وقيمة من ٠ لـ ٣ بس
create or replace function public._perms_ok(p jsonb) returns boolean
language sql immutable set search_path to 'public' as $$
  select case when p is null then true when jsonb_typeof(p) <> 'object' then false
    else not exists(select 1 from jsonb_each(p) e where not (e.key = any(_pages())) or e.value::text not in ('0','1','2','3')) end
$$;

create table if not exists public.jobs(
  key text primary key,
  name text not null,
  all_locs boolean not null default false,
  perms jsonb not null default '{}'::jsonb check (public._perms_ok(perms)),
  sort int not null default 100
);
insert into public.jobs(key,name,all_locs,perms,sort) values
  ('gm','مدير عام',true,(select jsonb_object_agg(k,3) from unnest(public._pages()) k),1),
  ('sales_manager','مدير مبيعات',true,'{"sell":2,"ord":2,"move_recv":2,"move_issue":2,"move_ret":2,"stock":1,"all":1,"prod":1,"review":2,"sup":1,"cust":1,"exp":2,"wd":2,"rep":1,"log":1,"people":1,"notif":1}',2),
  ('sales_rep','مندوب مبيعات',false,'{"sell":2,"move_recv":2,"move_issue":2,"move_ret":2,"stock":1,"exp":2,"wd":2}',3),
  ('warehouse','أمين مخزن',false,'{"sell":2,"ord":2,"move_recv":2,"move_issue":2,"move_ret":2,"stock":1,"sup":1,"exp":2,"wd":2,"log":1}',4),
  ('accountant','محاسب',true,'{"rep":1,"log":1,"exp":2,"wd":1,"all":1,"sup":1,"people":1}',5),
  ('marketing','تسويق',true,'{"rep":1,"cust":1,"revs":2,"fb":2,"prod":1}',6)
on conflict (key) do nothing;

-- phone = رقم الدخول (المدير بس بيغيره). contact_phone = رقم التواصل اللي الشخص بيكتبه بنفسه
alter table public.profiles
  add column if not exists job text references public.jobs(key),
  add column if not exists perms jsonb,
  add column if not exists locs text[],
  add column if not exists email text,
  add column if not exists contact_phone text,
  add column if not exists photo text,
  add column if not exists created_at timestamptz;
update public.profiles p set created_at = coalesce((select u.created_at from auth.users u where u.id = p.user_id), now()) where created_at is null;
alter table public.profiles alter column created_at set default now();

-- الصلاحيات القديمة (مستوى + صفحات) بالنظام الجديد. null = صلاحيات الوظيفة زي ما هي
create or replace function public._old_perms(p_role text, p_level int, p_pages text[]) returns jsonb
language sql immutable set search_path to 'public' as $$
  select case when p_role = 'manager' or (coalesce(cardinality(p_pages),0) = 0 and coalesce(p_level,3) = 3) then null else
    coalesce((select jsonb_object_agg(k, case when p_level <= 2 then 1 when p_level >= 4 then 3 else 2 end)
      from unnest(case when coalesce(cardinality(p_pages),0) > 0 then p_pages
                       when p_role = 'main' then array['sell','ord','stock','issue','recv','exp','rep','log']
                       else array['sell','stock','wd','vissue','vrecv','ret','exp','rep','log'] end) o,
        unnest(case when o in ('issue','vissue') then array['move_issue'] when o in ('recv','vrecv') then array['move_recv']
                    when o = 'ret' then array['move_ret'] when o = 'users' then array['people','jobs']
                    when o = 'staff' then array['people'] when o = any(_pages()) then array[o] else '{}' end) k), '{}'::jsonb) end
$$;

update public.profiles set perms = public._old_perms(role, level, pages), locs = case when role = 'manager' then '{*}'::text[] else locs end,
  job = case role when 'manager' then 'gm' when 'main' then 'warehouse' else 'sales_rep' end
where job is null;
alter table public.profiles alter column job set not null;
alter table public.profiles drop constraint if exists profiles_gm_check, drop constraint if exists profiles_perms_check;
alter table public.profiles add constraint profiles_gm_check check ((job = 'gm') = (role = 'manager')),
  add constraint profiles_perms_check check (public._perms_ok(perms));

create table if not exists public.attendance(
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  day date not null,
  in_at timestamptz not null,
  out_at timestamptz,
  primary key(user_id, day),
  check (out_at is null or out_at >= in_at)
);
create table if not exists public.staff_adjust(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  kind text not null check (kind in ('bonus','deduct')),
  amount numeric(12,2) not null check (amount > 0),
  note text,
  day date not null,
  request_id uuid unique,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists staff_adjust_user on public.staff_adjust(user_id, day);
create table if not exists public.notif_prefs(
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  topic text not null,
  "on" boolean not null,
  primary key(user_id, topic)
);
create table if not exists public.notif_reads(
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  notification_id uuid not null references public.notifications(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key(user_id, notification_id)
);
-- الجداول دي محدش بيوصلها مباشرة، الدوال بس
do $$ declare t text; begin
  foreach t in array array['jobs','attendance','staff_adjust','notif_prefs','notif_reads'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

alter table public.expenses add column if not exists tag text;
alter table public.expenses drop constraint if exists expenses_tag_check;
alter table public.expenses add constraint expenses_tag_check check (tag in ('personal','uber','shipping'));
alter table public.withdrawals add column if not exists person_id uuid references public.profiles(user_id) on delete set null;
-- السحب القديم اللي الموظف سجله لنفسه (الوحيد اللي ليه إجمالي)
update public.withdrawals w set person_id = w.user_id
  where w.person_id is null and w.total is not null and exists(select 1 from public.profiles p where p.user_id = w.user_id);
create index if not exists withdrawals_person on public.withdrawals(person_id, wdate);
create index if not exists sales_user_ts on public.sales(user_id, created_at);
alter table public.notifications add column if not exists topic text;
create index if not exists notifications_ts on public.notifications(created_at desc);
create unique index if not exists notifications_daily on public.notifications(ref) where kind = 'daily_sales';
insert into public.app_settings(key,value) values ('daily_sales_hour','23') on conflict (key) do nothing;

-- ========== ٢) مين يقدر يعمل إيه ==========
-- الحساب الموقوف مالوش دور ولا مكان ولا صلاحية
create or replace function public.my_role() returns text
language sql stable security definer set search_path to 'public' as $$ select role from profiles where user_id = auth.uid() and active $$;
create or replace function public.my_loc() returns text
language sql stable security definer set search_path to 'public' as $$ select location_id from profiles where user_id = auth.uid() and active $$;
create or replace function public.my_level() returns integer
language sql stable security definer set search_path to 'public' as $$ select coalesce((select level from profiles where user_id = auth.uid() and active), 1) $$;

create or replace function public.my_perm(p_page text) returns int
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select case when p.role = 'manager' then 3 else (coalesce(p.perms, j.perms)->>p_page)::int end
    from profiles p left join jobs j on j.key = p.job where p.user_id = auth.uid() and p.active), 0)
$$;
create or replace function public.my_all_locs() returns boolean
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select role = 'manager' or '*' = any(coalesce(locs,'{}')) from profiles where user_id = auth.uid() and active), false)
$$;
create or replace function public.my_locs() returns text[]
language sql stable security definer set search_path to 'public' as $$
  select case when my_all_locs() then (select array_agg(id order by sort) from locations)
    else array(select distinct x from unnest(array_append(coalesce(p.locs,'{}'), p.location_id)) x where x is not null) end
  from profiles p where p.user_id = auth.uid() and p.active
$$;
create or replace function public.can_loc(p_loc text) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select coalesce(my_role() = 'manager', false) or coalesce(p_loc = any(my_locs()), false)
$$;
create or replace function public.need(p_page text, p_lvl int) returns void
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if my_perm(p_page) < p_lvl then raise exception 'غير مسموح'; end if;
end $$;
create or replace function public.need_loc(p_loc text) returns void
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not can_loc(p_loc) then raise exception 'غير مسموح'; end if;
end $$;
-- اسم الشخص اللي داخل
create or replace function public.my_name() returns text
language sql stable security definer set search_path to 'public' as $$
  select coalesce(nullif(trim(p.full_name),''), my_staff_name(), p.username) from profiles p where p.user_id = auth.uid() and p.active
$$;

-- هل أقدر أشوف (١) أو أعدّل (٢) أو أمسح (٣) بيانات الشخص ده؟ غير المدير: في أماكنه بس، ومايعدّلش نفسه ولا مدير
create or replace function public.can_person(p_user text, p_lvl int default 1) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select case
      when my_role() = 'manager' then true
      when my_role() is null then false
      when p.user_id = auth.uid() then p_lvl <= 1
      when my_perm('people') < p_lvl or (p_lvl > 1 and p.role = 'manager') then false
      when my_all_locs() then true
      when '*' = any(coalesce(p.locs,'{}')) then false
      when p_lvl > 1 then array_remove(array_append(coalesce(p.locs,'{}'), p.location_id), null) <@ my_locs()
      else array_append(coalesce(p.locs,'{}'), p.location_id) && my_locs() end
    from profiles p where p.user_id::text = p_user), false)
$$;

-- كل الصفحات بمستواها (الناقص = ٠)
create or replace function public._perms_full(p jsonb) returns jsonb
language sql immutable set search_path to 'public' as $$ select jsonb_object_agg(k, coalesce((p->>k)::int, 0)) from unnest(_pages()) k $$;
create or replace function public._perms(p_user uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select _perms_full(case when p.role = 'manager' then (select perms from jobs where key = 'gm') else coalesce(p.perms, j.perms) end)
  from profiles p left join jobs j on j.key = p.job where p.user_id = p_user
$$;

-- ========== ٣) الإشعارات ==========
create or replace function public._topics() returns table(topic text, title text, hint text, def boolean, sort int)
language sql immutable set search_path to 'public' as $$
  values ('receive','استلام بضاعة','لما حد يستلم بضاعة في أي مكان',true,1),
    ('issue','صرف بضاعة','لما بضاعة تتنقل من مكان لمكان',false,2),
    ('return','مرتجع','لما عميل يرجّع حاجة',false,3),
    ('withdrawal','مسحوبات','لما موظف ياخد منتجات',true,4),
    ('daily_sales','مبيعات اليوم','رسالة واحدة كل ليلة بمبيعات كل فرع',true,5),
    ('sale','كل بيعة','إشعار مع كل فاتورة',false,6),
    ('expense','مصروف','لما يتسجل مصروف',false,7),
    ('low_stock','صنف قرّب يخلص','لما رصيد صنف يوصل ٣ أو أقل',false,8),
    ('balance_edit','تعديل رصيد','لما حد يغيّر رصيد بالجرد',false,9),
    ('sale_edit','تعديل فاتورة','لما فاتورة تتعدل أو تتمسح',false,10),
    ('site_order','طلب من الموقع','طلب جديد أو تأكيد طلب',true,11),
    ('feedback','شكوى أو اقتراح','لما عميل يبعت رسالة',false,12),
    ('signup','عميل جديد','لما حد يفتح حساب على الموقع',false,13)
$$;

create or replace function public._topic_of(p_kind text, p_ref uuid) returns text
language sql stable security definer set search_path to 'public' as $$
  select case
    when p_kind in ('voucher_request','voucher_reversed') then (select v.kind from voucher_requests v where v.id = p_ref)
    when p_kind = 'stock_receive' then 'receive' when p_kind = 'stock_issue' then 'issue'
    when p_kind = 'return_canceled' then 'return' when p_kind = 'withdrawal_add' then 'withdrawal'
    else p_kind end
$$;
update public.notifications set topic = public._topic_of(kind, ref) where topic is null;
insert into public.notif_reads(user_id, notification_id, read_at)
  select p.user_id, n.id, n.read_at from public.notifications n, public.profiles p where n.read_at is not null and p.role = 'manager'
  on conflict do nothing;

-- فيه حد مفعّل النوع ده؟
create or replace function public._topic_on(p_topic text) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists(select 1 from profiles p left join jobs j on j.key = p.job left join notif_prefs f on f.user_id = p.user_id and f.topic = p_topic
    where p.active and (p.role = 'manager' or coalesce((coalesce(p.perms, j.perms)->>'notif')::int, 0) >= 1)
      and coalesce(f."on", (select t.def from _topics() t where t.topic = p_topic), true))
$$;

-- الأنواع القديمة بتتسجل دايمًا (صفحة المراجعة والواتساب معتمدين عليها)، والجديدة لو فيه حد مفعّلها بس
create or replace function public._notify(p_kind text, p_title text, p_body text, p_ref uuid, p_location text, p_actor text, p_audience text default 'manager', p_target uuid default null) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare nid uuid := gen_random_uuid(); tp text := _topic_of(p_kind, p_ref);
begin
  if p_kind not in ('voucher_request','voucher_reversed','return','return_canceled','withdrawal','site_order') and not _topic_on(tp) then return null; end if;
  insert into notifications(id,kind,topic,title,body,ref,location_id,actor_user_id,actor_name,audience,target_user,channel)
  values (nid,p_kind,tp,p_title,p_body,p_ref,p_location,auth.uid(),coalesce(p_actor,my_name()),coalesce(p_audience,'manager'),p_target,'inapp');
  return nid;
end $$;

-- الإشعار عمره ما يوقّف بيع ولا تسجيل عميل: أي خطأ فيه بيتساب
create or replace function public.trg_notify() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare s sales; nm text;
begin
  begin
    if tg_table_name = 'sales' then
      -- آخر العملية، بعد ما الإجمالي يتحسب
      select * into s from sales where id = new.id;
      if found then perform _notify('sale','بيعة جديدة', coalesce(s.employee,'')||' · '||round(s.total,2)||' ج.م', s.id, s.location_id, s.employee); end if;
    elsif tg_table_name = 'expenses' then
      perform _notify('expense','مصروف جديد', coalesce(new.recorded_by,'')||' · '||round(new.amount,2)||' ج.م'||coalesce(' · '||new.details,''), new.id, new.location_id, new.recorded_by);
    elsif tg_table_name = 'stock' then
      select name||coalesce(' '||size_label,'') into nm from products where id = new.product_id;
      perform _notify('low_stock','صنف قرّب يخلص', nm||' · فاضل '||new.qty, new.product_id, new.location_id, null);
    elsif tg_table_name = 'site_feedback' then
      perform _notify('feedback','رسالة جديدة من عميل', coalesce(new.name,'عميل')||' بعت شكوى أو اقتراح', new.id, null, coalesce(new.name,'عميل'));
    elsif exists(select 1 from auth.users where id = new.user_id) then
      perform _notify('signup','عميل جديد على الموقع', new.name, new.user_id, null, new.name);
    end if;
  exception when others then raise log 'trg_notify: %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists t_notify_sale on public.sales;
create constraint trigger t_notify_sale after insert on public.sales deferrable initially deferred for each row execute function public.trg_notify();
drop trigger if exists t_notify_expense on public.expenses;
create trigger t_notify_expense after insert on public.expenses for each row execute function public.trg_notify();
drop trigger if exists t_notify_low on public.stock;
create trigger t_notify_low after update of qty on public.stock for each row when (old.qty > 3 and new.qty <= 3) execute function public.trg_notify();
drop trigger if exists t_notify_feedback on public.site_feedback;
create trigger t_notify_feedback after insert on public.site_feedback for each row execute function public.trg_notify();
drop trigger if exists t_notify_signup on public.customers;
create trigger t_notify_signup after insert on public.customers for each row execute function public.trg_notify();

-- تعديل الفاتورة بيتنفذ على كذا خطوة: إشعار واحد يكفي
create or replace function public._notify_sale_edit(p_sale uuid, p_loc text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if exists(select 1 from notifications where kind = 'sale_edit' and ref = p_sale and actor_user_id = auth.uid() and created_at > now() - interval '2 minutes') then return; end if;
  perform _notify('sale_edit','تعديل فاتورة', my_name()||' عدّل فاتورة '||upper(right(p_sale::text,6)), p_sale, p_loc, null);
end $$;

-- مبيعات اليوم: مرة واحدة لكل يوم بتوقيت القاهرة. الدالة بتتنده كل ساعة، واليوم بيخلص ٦ الصبح
-- عشان لو الساعة المختارة بعد نص الليل، أو الميعاد فات بسبب التوقيت الصيفي، اليوم الصح هو اللي يتبعت
create or replace function public._daily_sales(p_now timestamptz default now()) returns boolean
language plpgsql security definer set search_path to 'public' as $$
declare t timestamp := p_now at time zone 'Africa/Cairo'; d date := (t - interval '6 hours')::date; h int; a timestamptz; b timestamptz; bd text; tot numeric; n int;
begin
  select case when value ~ '^([01]?[0-9]|2[0-3])$' then value::int end into h from app_settings where key = 'daily_sales_hour';
  h := coalesce(h, 23);
  if t < d + make_interval(hours => case when h < 6 then h + 24 else h end) then return false; end if;
  a := d::timestamp at time zone 'Africa/Cairo'; b := (d + 1)::timestamp at time zone 'Africa/Cairo';
  select string_agg(x.name||': '||round(x.v,2)||' ج.م ('||x.c||' فاتورة)', E'\n' order by x.sort), sum(x.v), sum(x.c) into bd, tot, n
    from (select l.name, l.sort, coalesce(sum(s.total),0) v, count(s.id) c from locations l
          left join sales s on s.location_id = l.id and s.created_at >= a and s.created_at < b group by l.id, l.name, l.sort) x;
  insert into notifications(kind, topic, title, body, ref) values ('daily_sales','daily_sales',
    'مبيعات يوم '||to_char(d,'DD/MM')||': '||round(tot,2)||' ج.م ('||n||' فاتورة)', bd, md5('daily_sales'||d)::uuid)
    on conflict (ref) where kind = 'daily_sales' do nothing;
  return found;
end $$;
do $$ begin
  if exists(select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('daily_sales_hourly', '55 * * * *', 'select public._daily_sales()');
  end if;
end $$;

create or replace function public.app_notifs(p_limit int default 50) returns table(id uuid, at timestamptz, kind text, topic text, title text, body text, location_id text, actor text, read boolean)
language plpgsql stable security definer set search_path to 'public' as $$
#variable_conflict use_column
declare ls text[] := my_locs(); al boolean := my_all_locs();
begin
  perform need('notif',1);
  return query select n.id, n.created_at, n.kind, n.topic, n.title, n.body, n.location_id, n.actor_name, r.user_id is not null
    from notifications n left join _topics() t on t.topic = n.topic
      left join notif_prefs f on f.user_id = auth.uid() and f.topic = n.topic
      left join notif_reads r on r.user_id = auth.uid() and r.notification_id = n.id
    where (n.target_user = auth.uid() or (n.target_user is null and (n.location_id = any(ls) or (n.location_id is null and al))))
      and coalesce(f."on", t.def, true)
    order by n.created_at desc limit least(greatest(coalesce(p_limit,50),1),200);
end $$;
create or replace function public.app_notif_seen(p_ids uuid[] default null) returns void
language plpgsql security definer set search_path to 'public' as $$
declare ls text[] := my_locs(); al boolean := my_all_locs();
begin
  perform need('notif',1);
  insert into notif_reads(user_id, notification_id)
    select auth.uid(), n.id from notifications n where (p_ids is null or n.id = any(p_ids))
      and (n.target_user = auth.uid() or (n.target_user is null and (n.location_id = any(ls) or (n.location_id is null and al))))
    on conflict do nothing;
end $$;
create or replace function public.app_notif_prefs() returns table(topic text, title text, hint text, "on" boolean)
language plpgsql stable security definer set search_path to 'public' as $$
#variable_conflict use_column
begin
  perform need('notif',1);
  return query select t.topic, t.title, t.hint, coalesce(f."on", t.def) from _topics() t
    left join notif_prefs f on f.user_id = auth.uid() and f.topic = t.topic order by t.sort;
end $$;
create or replace function public.app_notif_pref_set(p_topic text, p_on boolean) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  perform need('notif',1);
  if p_on is null or not exists(select 1 from _topics() t where t.topic = p_topic) then raise exception 'نوع الإشعار غير صحيح'; end if;
  insert into notif_prefs values (auth.uid(), p_topic, p_on) on conflict (user_id, topic) do update set "on" = excluded."on";
end $$;

-- ========== ٤) الأشخاص والوظائف ==========
create or replace function public._person_json(p_user uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('user_id',p.user_id,'username',p.username,'name',coalesce(nullif(trim(p.full_name),''),
      (select s.name from staff s where s.user_id = p.user_id and s.active order by s.created_at limit 1), p.username),
    'phone',p.phone,'phone_contact',p.contact_phone,'email',p.email,'photo',p.photo,'role',p.role,'job',p.job,'job_name',j.name,
    'location_id',p.location_id,'locs',coalesce(to_jsonb(p.locs),'[]'::jsonb),'perms_custom',p.perms is not null,'perms',_perms(p.user_id),'active',p.active)
  from profiles p left join jobs j on j.key = p.job where p.user_id = p_user
$$;

-- null = الحساب موقوف أو مش موظف
create or replace function public.app_me() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select _person_json(auth.uid()) || jsonb_build_object('locs', to_jsonb(my_locs())) where my_role() is not null
$$;

create or replace function public.app_people() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  perform need('people',1);
  return coalesce((select jsonb_agg(x order by x->>'name') from (select _person_json(p.user_id) x from profiles p where can_person(p.user_id::text,1)) q), '[]'::jsonb);
end $$;

create or replace function public.app_people_names() returns table(user_id uuid, name text, location_id text)
language plpgsql stable security definer set search_path to 'public' as $$
#variable_conflict use_column
begin
  if my_role() is null then raise exception 'غير مسموح'; end if;
  return query select p.user_id, _person_json(p.user_id)->>'name', p.location_id from profiles p
    where p.active and (my_all_locs() or p.user_id = auth.uid() or array_append(coalesce(p.locs,'{}'), p.location_id) && my_locs()) order by 2;
end $$;

create or replace function public._phone(p text) returns text
language plpgsql immutable set search_path to 'public' as $$
declare ph text := regexp_replace(regexp_replace(coalesce(p,''),'\D','','g'),'^20','0');
begin
  if ph !~ '^01[0-9]{9}$' then raise exception 'رقم التليفون غير صحيح'; end if;
  return ph;
end $$;
create or replace function public._email(p text) returns text
language plpgsql immutable set search_path to 'public' as $$
declare e text := lower(trim(coalesce(p,'')));
begin
  if e = '' then return null; end if;
  if length(e) > 200 or e !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'الإيميل غير صحيح'; end if;
  return e;
end $$;
-- فتح حساب دخول برقم الموبايل
create or replace function public._login_create(p_phone text, p_password text, p_name text) returns uuid
language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare uid uuid := gen_random_uuid(); em text := p_phone || '@pos.beitelhana.app';
begin
  if length(coalesce(p_password,'')) < 6 then raise exception 'كلمة السر لازم ٦ حروف على الأقل'; end if;
  if exists(select 1 from auth.users u where u.email = em) or exists(select 1 from profiles where p_phone in (phone, username)) then raise exception 'الرقم ده متسجل قبل كده'; end if;
  insert into auth.users(id, instance_id, email, encrypted_password, email_confirmed_at, created_at, updated_at, aud, role, raw_app_meta_data, raw_user_meta_data)
  values (uid,'00000000-0000-0000-0000-000000000000', em, crypt(p_password, gen_salt('bf')), now(), now(), now(), 'authenticated','authenticated',
    '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('name', coalesce(p_name,'')));
  update auth.users set confirmation_token='', recovery_token='', email_change='', email_change_token_new='',
    email_change_token_current='', reauthentication_token='', phone_change='', phone_change_token=''
  where id = uid;
  insert into auth.identities(id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', em), 'email', now(), now(), now());
  return uid;
end $$;

-- الوظيفة والمكان لازم يكونوا صح، وغير المدير: مايديش وظيفة أعلى منه، ولا فيها إدارة أشخاص أو وظايف، ولا بره أماكنه
create or replace function public._person_rules(p_job text, p_old_job text, p_loc text, p_locs text[]) returns void
language plpgsql stable security definer set search_path to 'public' as $$
declare jp jsonb;
begin
  select perms into jp from jobs where key = p_job;
  if not found then raise exception 'الوظيفة مش موجودة'; end if;
  if p_loc is not null and not exists(select 1 from locations where id = p_loc) then raise exception 'الفرع مش موجود'; end if;
  if p_locs is not null and p_locs <> '{*}' and exists(select 1 from unnest(p_locs) x where x is null or x not in (select id from locations)) then raise exception 'الفرع مش موجود'; end if;
  if p_loc is null and p_locs is null then raise exception 'اختار الفرع'; end if;
  if my_role() = 'manager' then return; end if;
  if p_job is distinct from p_old_job then
    if p_job = 'gm' or coalesce((jp->>'people')::int,0) > 0 or coalesce((jp->>'jobs')::int,0) > 0 then raise exception 'الوظيفة دي بيديها المدير بس'; end if;
    if exists(select 1 from jsonb_each_text(jp) e where e.value::int > my_perm(e.key)) then raise exception 'مينفعش تدي وظيفة صلاحياتها أعلى من صلاحياتك'; end if;
  end if;
  if (p_loc is not null and not can_loc(p_loc)) or (p_locs is not null and not my_all_locs() and not (p_locs <@ my_locs())) then raise exception 'الفرع ده مش من فروعك'; end if;
end $$;
-- أماكن الشخص: الوظيفة اللي على كل الفروع بتاخد '{*}' لو ماتحددش غير كده
create or replace function public._locs_norm(p_job text, p_locs text[]) returns text[]
language sql stable security definer set search_path to 'public' as $$
  select case when p_job = 'gm' or '*' = any(p_locs) then '{*}'::text[] when cardinality(p_locs) > 0 then p_locs
    when (select all_locs from jobs where key = p_job) then '{*}'::text[] end
$$;
create or replace function public._role_of(p_job text) returns text
language sql immutable set search_path to 'public' as $$ select case p_job when 'gm' then 'manager' when 'warehouse' then 'main' else 'branch' end $$;
create or replace function public._keep_manager() returns void
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not exists(select 1 from profiles where role = 'manager' and active) then raise exception 'لازم يفضل مدير واحد شغال على الأقل'; end if;
end $$;

create or replace function public.app_person_create(p_phone text, p_password text, p_name text, p_job text, p_location text default null, p_locs text[] default null, p_email text default null) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare uid uuid; ph text; nm text := left(trim(coalesce(p_name,'')),80); ls text[]; lc text := nullif(p_location,'');
begin
  perform need('people',2);
  if length(nm) < 2 then raise exception 'اكتب الاسم'; end if;
  ph := _phone(p_phone);
  ls := _locs_norm(p_job, p_locs);
  if lc is null and ls <> '{*}' then lc := ls[1]; end if;
  perform _person_rules(p_job, null, lc, ls);
  uid := _login_create(ph, p_password, nm);
  insert into profiles(user_id, username, role, location_id, phone, full_name, job, locs, email, active)
  values (uid, ph, _role_of(p_job), lc, ph, nm, p_job, ls, _email(p_email), true);
  return uid;
end $$;

-- null = سيب القيمة زي ما هي، ما عدا p_perms (null = صلاحيات الوظيفة) و p_locs (null = أماكن الوظيفة)
create or replace function public.app_person_save(p_user uuid, p_name text, p_phone text, p_email text, p_job text, p_location text, p_locs text[], p_perms jsonb, p_active boolean) returns void
language plpgsql security definer set search_path to 'public' as $$
declare o profiles; jb text; ls text[]; lc text; ph text; em text; pm jsonb := p_perms; old jsonb := _perms(p_user);
begin
  perform need('people',2);
  select * into o from profiles where user_id = p_user for update;
  if not found then raise exception 'الحساب مش موجود'; end if;
  if not can_person(p_user::text, 2) then raise exception 'غير مسموح'; end if;
  if not _perms_ok(p_perms) then raise exception 'الصلاحيات غير صحيحة'; end if;
  jb := coalesce(p_job, o.job); ls := _locs_norm(jb, p_locs); lc := coalesce(nullif(p_location,''), o.location_id);
  if lc is null and ls <> '{*}' then lc := ls[1]; end if;
  if my_role() <> 'manager' then
    if (old->>'people')::int >= 2 or (old->>'jobs')::int >= 1 then raise exception 'الشخص ده بيعدّله المدير بس'; end if;
    -- الصلاحيات الخاصة بترجع زي ما هي بس. أي تغيير فيها من المدير
    if (p_perms is null and o.perms is not null) or (p_perms is not null and (_perms_full(p_perms) <> old or (o.perms is null and jb <> o.job))) then
      raise exception 'الصلاحيات الخاصة بيغيّرها المدير بس'; end if;
    pm := o.perms;
  end if;
  if jb = 'gm' then pm := null; end if;
  perform _person_rules(jb, o.job, lc, ls);
  if nullif(trim(coalesce(p_phone,'')),'') is not null then
    ph := _phone(p_phone);
    if ph is distinct from o.phone then
      em := ph || '@pos.beitelhana.app';
      if exists(select 1 from auth.users where email = em and id <> p_user) or exists(select 1 from profiles where ph in (phone, username) and user_id <> p_user) then
        raise exception 'الرقم ده متسجل قبل كده'; end if;
      update auth.users set email = em, updated_at = now() where id = p_user;
      update auth.identities set identity_data = identity_data || jsonb_build_object('email', em), updated_at = now() where user_id = p_user and provider = 'email';
      update profiles set phone = ph, username = ph where user_id = p_user;
    end if;
  end if;
  update profiles set full_name = coalesce(nullif(left(trim(p_name),80),''), full_name), email = case when p_email is null then email else _email(p_email) end,
    job = jb, role = _role_of(jb), location_id = lc, locs = ls, perms = pm, pages = null, level = 3, active = coalesce(p_active, active)
  where user_id = p_user;
  perform _keep_manager();
end $$;

-- بيانات التواصل بس: null = سيبها، والفاضي = امسحها. رقم الدخول مابيتلمسش من هنا
create or replace function public.app_me_save(p_phone_contact text default null, p_email text default null, p_photo text default null) returns void
language plpgsql security definer set search_path to 'public' as $$
declare me uuid := auth.uid(); ph text := nullif(trim(coalesce(p_phone_contact,'')),'');
begin
  if my_role() is null then raise exception 'غير مسموح'; end if;
  if ph is not null then ph := _phone(ph); end if;
  if coalesce(p_photo,'') <> '' and p_photo !~ ('^'||me||'/[A-Za-z0-9_-]+\.(webp|jpg|jpeg)$') then raise exception 'مسار الصورة غير صحيح'; end if;
  update profiles set contact_phone = case when p_phone_contact is null then contact_phone else ph end,
    email = case when p_email is null then email else _email(p_email) end,
    photo = case when p_photo is null then photo else nullif(p_photo,'') end
  where user_id = me;
end $$;

create or replace function public.app_jobs() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if greatest(my_perm('people'), my_perm('jobs')) < 1 then raise exception 'غير مسموح'; end if;
  return (select jsonb_agg(jsonb_build_object('key',j.key,'name',j.name,'all_locs',j.all_locs,'perms',_perms_full(j.perms),'sort',j.sort,
    'people',(select count(*) from profiles p where p.job = j.key and p.active)) order by j.sort, j.name) from jobs j);
end $$;
-- وظيفة جديدة: المفتاح فاضي أو job_ وبعدها ٨ حروف/أرقام
create or replace function public.app_job_save(p_key text, p_name text, p_all_locs boolean, p_perms jsonb) returns text
language plpgsql security definer set search_path to 'public' as $$
declare k text := nullif(trim(coalesce(p_key,'')),''); nm text := left(trim(coalesce(p_name,'')),60);
begin
  if my_role() is distinct from 'manager' then raise exception 'غير مسموح'; end if;
  if k = 'gm' then raise exception 'صلاحيات المدير العام مابتتغيرش'; end if;
  if nm = '' then raise exception 'اكتب اسم الوظيفة'; end if;
  if p_perms is null or not _perms_ok(p_perms) then raise exception 'الصلاحيات غير صحيحة'; end if;
  if exists(select 1 from jobs where name = nm and key is distinct from k) then raise exception 'فيه وظيفة بنفس الاسم'; end if;
  update jobs set name = nm, all_locs = coalesce(p_all_locs, all_locs), perms = p_perms where key = k;
  if found then return k; end if;
  k := coalesce(k, 'job_'||substr(md5(gen_random_uuid()::text),1,8));
  if k !~ '^job_[0-9a-f]{8}$' then raise exception 'مفتاح الوظيفة غير صحيح'; end if;
  insert into jobs(key,name,all_locs,perms) values (k,nm,coalesce(p_all_locs,false),p_perms);
  return k;
end $$;

-- دوال الحسابات القديمة بنفس شكلها، وبتظبط الوظيفة والصلاحيات معاها
create or replace function public.app_admin_create_user(p_phone text, p_password text, p_name text, p_role text, p_location text, p_level integer, p_pages text[]) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare uid uuid; ph text; rl text := coalesce(p_role,'branch');
begin
  if my_role() is distinct from 'manager' then raise exception 'غير مسموح'; end if;
  ph := _phone(p_phone);
  uid := _login_create(ph, p_password, p_name);
  insert into profiles(user_id, username, role, location_id, phone, full_name, level, pages, active, job, perms, locs)
  values (uid, ph, rl, p_location, ph, coalesce(p_name,''), coalesce(p_level,3), p_pages, true,
    case rl when 'manager' then 'gm' when 'main' then 'warehouse' else 'sales_rep' end, _old_perms(rl, p_level, p_pages), case when rl = 'manager' then '{*}'::text[] end);
  return uid;
end $$;
create or replace function public.app_admin_update_user(p_user uuid, p_name text, p_role text, p_location text, p_level integer, p_pages text[], p_active boolean) returns void
language plpgsql security definer set search_path to 'public' as $$
declare o profiles; rl text; lv int; same boolean;
begin
  if my_role() is distinct from 'manager' then raise exception 'غير مسموح'; end if;
  select * into o from profiles where user_id = p_user for update;
  if not found then raise exception 'الحساب مش موجود'; end if;
  rl := coalesce(p_role, o.role); lv := coalesce(p_level, o.level);
  -- الدور زي ما هو = الوظيفة زي ما هي، والصفحات زي ما هي = الصلاحيات زي ما هي
  same := rl = o.role;
  update profiles set full_name = coalesce(nullif(trim(p_name),''), full_name), role = rl, location_id = p_location, level = lv, pages = p_pages,
    active = coalesce(p_active, active),
    job = case when same then o.job when rl = 'manager' then 'gm' when rl = 'main' then 'warehouse' else 'sales_rep' end,
    perms = case when same and lv = o.level and p_pages is not distinct from o.pages then o.perms else _old_perms(rl, lv, p_pages) end,
    locs = case when same then o.locs when rl = 'manager' then '{*}'::text[] end
  where user_id = p_user;
  perform _keep_manager();
end $$;

-- ========== ٥) الحضور والخصم وكارت الموظف ==========
-- يوم الحضور الحالي: النهارده، أو وردية لسه مفتوحة من امبارح (لحد ١٦ ساعة)
create or replace function public._attend_now(p_user uuid) returns attendance
language sql stable security definer set search_path to 'public' as $$
  select a from attendance a where a.user_id = p_user
    and (a.day = (now() at time zone 'Africa/Cairo')::date or (a.out_at is null and a.in_at > now() - interval '16 hours' and a.in_at <= now()))
  order by a.day desc limit 1
$$;
create or replace function public.app_attend(p_kind text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare me uuid := auth.uid(); d date := (now() at time zone 'Africa/Cairo')::date; r attendance;
begin
  if my_role() is null then raise exception 'غير مسموح'; end if;
  if p_kind = 'in' then
    insert into attendance(user_id, day, in_at) values (me, d, now()) on conflict do nothing;
    select * into r from attendance where user_id = me and day = d;
  elsif p_kind = 'out' then
    r := _attend_now(me);
    if r.day is null then raise exception 'سجّل حضورك الأول'; end if;
    update attendance set out_at = greatest(now(), in_at) where user_id = me and day = r.day returning * into r;
  else raise exception 'نوع غير صحيح'; end if;
  return jsonb_build_object('day', r.day, 'in_at', r.in_at, 'out_at', r.out_at);
end $$;
create or replace function public.app_attend_set(p_user uuid, p_day date, p_in timestamptz, p_out timestamptz default null) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  perform need('people',2);
  if not can_person(p_user::text, 2) then raise exception 'غير مسموح'; end if;
  if p_day is null or p_in is null then raise exception 'اكتب معاد الحضور'; end if;
  if p_day > (now() at time zone 'Africa/Cairo')::date then raise exception 'اليوم ده لسه ماجاش'; end if;
  if (p_in at time zone 'Africa/Cairo')::date <> p_day then raise exception 'معاد الحضور مش في نفس اليوم'; end if;
  if p_out <= p_in or p_out > p_in + interval '24 hours' then raise exception 'معاد الانصراف غير صحيح'; end if;
  insert into attendance(user_id, day, in_at, out_at) values (p_user, p_day, p_in, p_out)
    on conflict (user_id, day) do update set in_at = excluded.in_at, out_at = excluded.out_at;
end $$;
create or replace function public.app_attend_del(p_user uuid, p_day date) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  perform need('people',3);
  if not can_person(p_user::text, 3) then raise exception 'غير مسموح'; end if;
  delete from attendance where user_id = p_user and day = p_day;
end $$;

create or replace function public.app_adjust_add(p_user uuid, p_kind text, p_amount numeric, p_note text default null, p_day date default null, p_request uuid default null) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare aid uuid;
begin
  perform need('people',2);
  if not can_person(p_user::text, 2) then raise exception 'غير مسموح'; end if;
  if p_kind is null or p_kind not in ('bonus','deduct') then raise exception 'نوع غير صحيح'; end if;
  if p_amount is null or round(p_amount,2) <= 0 then raise exception 'المبلغ غير صحيح'; end if;
  insert into staff_adjust(user_id, kind, amount, note, day, request_id, created_by)
    values (p_user, p_kind, p_amount, left(nullif(trim(coalesce(p_note,'')),''),300), coalesce(p_day,(now() at time zone 'Africa/Cairo')::date), p_request, auth.uid())
    on conflict (request_id) do nothing returning id into aid;
  if aid is null then select id into aid from staff_adjust where request_id = p_request; end if;
  return aid;
end $$;
create or replace function public.app_adjust_del(p_id uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare u uuid;
begin
  perform need('people',3);
  select user_id into u from staff_adjust where id = p_id;
  if u is null then return; end if;
  if not can_person(u::text, 3) then raise exception 'غير مسموح'; end if;
  delete from staff_adjust where id = p_id;
end $$;

-- كارت الشخص في شهر (بتوقيت القاهرة). المرتجعات = عدد مرتجعات الشهر من فواتيره
create or replace function public.app_person_card(p_user uuid, p_year int, p_month int) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare d1 date; d2 date; a timestamptz; b timestamptz; t attendance; res jsonb;
begin
  if not can_person(p_user::text, 1) then raise exception 'غير مسموح'; end if;
  if p_year is null or p_month is null or p_year not between 2020 and 2100 or p_month not between 1 and 12 then raise exception 'الشهر غير صحيح'; end if;
  d1 := make_date(p_year, p_month, 1); d2 := (d1 + interval '1 month')::date;
  a := d1::timestamp at time zone 'Africa/Cairo'; b := d2::timestamp at time zone 'Africa/Cairo';
  t := _attend_now(p_user);
  res := jsonb_build_object('person', _person_json(p_user), 'today', jsonb_build_object('day', t.day, 'in_at', t.in_at, 'out_at', t.out_at));
  res := res || (select jsonb_build_object('days', coalesce(jsonb_agg(jsonb_build_object('day',day,'in_at',in_at,'out_at',out_at,'hours',h) order by day desc),'[]'::jsonb),
      'days_count', count(*), 'hours', coalesce(sum(h),0))
    from (select day, in_at, out_at, round((extract(epoch from out_at - in_at)/3600)::numeric,2) h from attendance where user_id = p_user and day >= d1 and day < d2) x);
  res := res || (with s as (select s.id, s.total, (s.created_at at time zone 'Africa/Cairo')::date d, (select coalesce(sum(qty),0) from sale_items where sale_id = s.id) q
      from sales s where s.user_id = p_user and s.created_at >= a and s.created_at < b)
    select jsonb_build_object('sales', jsonb_build_object('count',(select count(*) from s),'items',(select coalesce(sum(q),0) from s),'total',(select coalesce(sum(total),0) from s),
        'returns',(select count(*) from returns r join sales z on z.id = r.sale_id where z.user_id = p_user and r.status = 'posted' and r.created_at >= a and r.created_at < b)),
      'daily', coalesce((select jsonb_agg(jsonb_build_object('day',d,'count',c,'total',v) order by d) from (select d, count(*) c, sum(total) v from s group by d) g),'[]'::jsonb)));
  res := res || jsonb_build_object('withdrawals', coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'day',w.wdate,'note',w.note,'total',coalesce(w.total,0),
      'items',(select coalesce(jsonb_agg(jsonb_build_object('name',p.name||coalesce(' '||p.size_label,''),'qty',i.qty) order by p.code),'[]'::jsonb) from withdrawal_items i join products p on p.id = i.product_id where i.withdrawal_id = w.id))
      order by w.wdate desc, w.created_at desc) from withdrawals w where w.person_id = p_user and w.wdate >= d1 and w.wdate < d2),'[]'::jsonb));
  return res || (select jsonb_build_object('adjust', coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'amount',amount,'note',note,'day',day) order by day desc, created_at desc),'[]'::jsonb),
      'bonus', coalesce(sum(amount) filter (where kind = 'bonus'),0), 'deduct', coalesce(sum(amount) filter (where kind = 'deduct'),0))
    from staff_adjust where user_id = p_user and day >= d1 and day < d2);
end $$;

-- ========== ٦) المصروف والسحب ==========
create or replace function public.app_expense_add(p_location text, p_amount numeric, p_tag text default null, p_note text default null, p_request uuid default null) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare eid uuid; tg text := nullif(trim(coalesce(p_tag,'')),''); nt text := left(nullif(trim(coalesce(p_note,'')),''),500);
begin
  perform need('exp',2); perform need_loc(p_location);
  if tg not in ('personal','uber','shipping') then raise exception 'نوع غير صحيح'; end if;
  if tg is null and nt is null then raise exception 'اختار النوع أو اكتب المصروف في إيه'; end if;
  if p_amount is null or round(p_amount,2) <= 0 then raise exception 'المبلغ غير صحيح'; end if;
  -- الشخصي بيفضل نوع لوحده عشان التقارير القديمة
  insert into expenses(location_id,kind,tag,amount,details,expense_date,recorded_by,request_id,user_id)
    values (p_location, case when tg = 'personal' then 'personal' else 'expense' end, tg, p_amount, nt, (now() at time zone 'Africa/Cairo')::date, my_name(), p_request, auth.uid())
    on conflict (request_id) do nothing returning id into eid;
  if eid is null then select id into eid from expenses where request_id = p_request; end if;
  return eid;
end $$;

create or replace function public._withdraw_post(p_location text, p_kind text, p_person uuid, p_name text, p_items jsonb, p_note text, p_date date, p_request uuid) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare wid uuid; it jsonb; q int; pid uuid; pr numeric; tot numeric := 0; me text := my_name(); nt text := nullif(trim(coalesce(p_note,'')),'');
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'مفيش أصناف'; end if;
  if p_request is not null then
    perform pg_advisory_xact_lock(hashtext(p_request::text));
    select id into wid from withdrawals where request_id = p_request;
    if found then return wid; end if;
  end if;
  wid := gen_random_uuid();
  insert into withdrawals(id,location_id,kind,person,person_id,note,wdate,request_id,user_id,recorded_by,total)
  values (wid,p_location,p_kind,p_name,p_person,nt,coalesce(p_date,(now() at time zone 'Africa/Cairo')::date),p_request,auth.uid(),me,0);
  for it in select * from jsonb_array_elements(p_items) loop
    pid := (it->>'product_id')::uuid;
    q := (it->>'qty')::int;
    if q is null or q <= 0 then raise exception 'كمية غير صحيحة'; end if;
    select coalesce(price,0) into pr from products where id = pid;
    insert into withdrawal_items(withdrawal_id,product_id,qty,price) values (wid,pid,q,pr)
      on conflict (withdrawal_id,product_id) do update set qty = withdrawal_items.qty + excluded.qty;
    perform _move(p_location,pid,-q,'withdrawal',wid,
      coalesce(nt, case p_kind when 'salary' then 'سحب جزء من المرتب' else 'استخدام شخصي' end), false, me);
    tot := tot + pr*q;
  end loop;
  update withdrawals set total = tot where id = wid;
  perform _notify('withdrawal', case p_kind when 'salary' then 'سحب من المرتب' else 'سحب منتجات' end,
    me || ' سجل سحب' || case when p_person is distinct from auth.uid() then ' لـ ' || p_name else '' end || ' بقيمة ' || round(tot,2) || ' ج.م', wid, p_location, me);
  return wid;
end $$;
create or replace function public.app_withdraw_add(p_location text, p_person uuid, p_items jsonb, p_note text, p_request uuid default null) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare who uuid := coalesce(p_person, auth.uid());
begin
  perform need('wd',2); perform need_loc(p_location);
  if nullif(trim(coalesce(p_note,'')),'') is null then raise exception 'اكتب السبب'; end if;
  if who <> auth.uid() then
    perform need('people',1);
    if not can_person(who::text,1) or not exists(select 1 from profiles where user_id = who and active) then raise exception 'الشخص ده مش متاح'; end if;
  end if;
  return _withdraw_post(p_location, 'personal', who, _person_json(who)->>'name', p_items, p_note, null, p_request);
end $$;

-- ========== ٧) الدوال الموجودة: نفس الشغل، بس بصلاحية الصفحة والمكان بدل "مدير ولا لأ" ==========
-- (كان فيها كمان if my_role()<>'manager'، ودي بتعدّي لو الحساب مالوش دور أصلًا: عميل من الموقع مثلًا)

-- البيع. الخصم للمدير بس
create or replace function public.app_sell(p_location text, p_items jsonb, p_request uuid default null::uuid, p_employee text default null::text) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare sid uuid := gen_random_uuid(); it jsonb; pr numeric; tot numeric := 0; q int; pid uuid; emp text;
begin
  perform need('sell',2);
  perform need_loc(p_location);
  if jsonb_array_length(p_items)=0 then raise exception 'السلة فاضية'; end if;
  emp := nullif(trim(coalesce(p_employee,'')), '');
  if emp is not null and emp is distinct from my_name() and not exists(select 1 from staff where location_id=p_location and name=emp and active) then
    raise exception 'اسم الموظف مش موجود في القايمة: %', emp;
  end if;
  if p_request is not null then
    perform pg_advisory_xact_lock(hashtext(p_request::text));
    select id into sid from sales where request_id = p_request;
    if found then return sid; end if;
    sid := gen_random_uuid();
  end if;
  insert into sales(id,location_id,user_id,total,request_id,employee) values (sid,p_location,auth.uid(),0,p_request,emp);
  for it in select * from jsonb_array_elements(p_items) loop
    pid := (it->>'product_id')::uuid; q := (it->>'qty')::int;
    if q <= 0 then raise exception 'كمية غير صحيحة'; end if;
    select coalesce(price,0) into pr from products where id=pid;
    insert into sale_items(sale_id,product_id,qty,price) values (sid,pid,q,pr)
      on conflict (sale_id,product_id) do update set qty = sale_items.qty + excluded.qty;
    perform _move(p_location,pid,-q,'sale',sid,null,false,emp);
    tot := tot + pr*q;
  end loop;
  update sales set total = tot where id = sid;
  return sid;
end $$;

create or replace function public.app_sell_disc(p_location text, p_items jsonb, p_request uuid default null::uuid, p_employee text default null::text, p_discount_pct numeric default 0) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare sid uuid := gen_random_uuid(); it jsonb; pr numeric; tot numeric := 0; q int; pid uuid; emp text; disc numeric := 0; pct numeric := coalesce(p_discount_pct,0);
begin
  perform need('sell',2);
  perform need_loc(p_location);
  if pct < 0 or pct > 100 then raise exception 'نسبة الخصم غير صحيحة'; end if;
  if pct > 0 and my_role() is distinct from 'manager' then raise exception 'الخصم للمدير بس'; end if;
  if jsonb_array_length(p_items)=0 then raise exception 'السلة فاضية'; end if;
  emp := nullif(trim(coalesce(p_employee,'')), '');
  if emp is not null and emp is distinct from my_name() and not exists(select 1 from staff where location_id=p_location and name=emp and active) then
    raise exception 'اسم الموظف مش موجود في القايمة: %', emp; end if;
  if p_request is not null then
    perform pg_advisory_xact_lock(hashtext(p_request::text));
    select id into sid from sales where request_id = p_request;
    if found then return sid; end if;
    sid := gen_random_uuid();
  end if;
  insert into sales(id,location_id,user_id,total,request_id,employee,subtotal,discount_pct,discount_amount)
    values (sid,p_location,auth.uid(),0,p_request,emp,0,pct,0);
  for it in select * from jsonb_array_elements(p_items) loop
    pid := (it->>'product_id')::uuid; q := (it->>'qty')::int;
    if q <= 0 then raise exception 'كمية غير صحيحة'; end if;
    select coalesce(price,0) into pr from products where id=pid;
    insert into sale_items(sale_id,product_id,qty,price) values (sid,pid,q,pr)
      on conflict (sale_id,product_id) do update set qty = sale_items.qty + excluded.qty;
    perform _move(p_location,pid,-q,'sale',sid,null,false,emp);
    tot := tot + pr*q;
  end loop;
  disc := round(tot * pct / 100.0, 2);
  update sales set subtotal = tot, discount_amount = disc, total = tot - disc where id = sid;
  return sid;
end $$;

create or replace function public.app_sell_pay(p_location text, p_items jsonb, p_request uuid default null::uuid, p_employee text default null::text, p_discount_pct numeric default 0, p_pay_method text default 'cash'::text) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare sid uuid := gen_random_uuid(); it jsonb; pr numeric; tot numeric := 0; q int; pid uuid; emp text;
  disc numeric := 0; pct numeric := coalesce(p_discount_pct,0); pm text := coalesce(nullif(trim(p_pay_method),''),'cash');
  comp record;
begin
  perform need('sell',2);
  perform need_loc(p_location);
  if pm not in ('cash','instapay','vodafone') then raise exception 'طريقة الدفع غير صحيحة'; end if;
  if pct < 0 or pct > 100 then raise exception 'نسبة الخصم غير صحيحة'; end if;
  if pct > 0 and my_role() is distinct from 'manager' then raise exception 'الخصم للمدير بس'; end if;
  if jsonb_array_length(p_items) = 0 then raise exception 'السلة فاضية'; end if;
  emp := nullif(trim(coalesce(p_employee,'')),'');
  if emp is not null and emp is distinct from my_name() and not exists(select 1 from staff where location_id = p_location and name = emp and active) then
    raise exception 'اسم الموظف مش موجود في القايمة: %', emp;
  end if;
  if p_request is not null then
    perform pg_advisory_xact_lock(hashtext(p_request::text));
    select id into sid from sales where request_id = p_request;
    if found then return sid; end if;
    sid := gen_random_uuid();
  end if;
  insert into sales(id,location_id,user_id,total,request_id,employee,subtotal,discount_pct,discount_amount,pay_method)
  values (sid,p_location,auth.uid(),0,p_request,emp,0,pct,0,pm);
  for it in select * from jsonb_array_elements(p_items) loop
    pid := (it->>'product_id')::uuid;
    q := (it->>'qty')::int;
    if q <= 0 then raise exception 'كمية غير صحيحة'; end if;
    select coalesce(price,0) into pr from products where id = pid;
    insert into sale_items(sale_id,product_id,qty,price) values (sid,pid,q,pr)
      on conflict (sale_id,product_id) do update set qty = sale_items.qty + excluded.qty;
    if exists(select 1 from bundles where product_id = pid) then
      for comp in select product_id, qty from bundle_items where bundle_id = pid loop
        perform _move(p_location, comp.product_id, -(q*comp.qty), 'sale', sid, 'عرض', false, emp);
      end loop;
    else
      perform _move(p_location,pid,-q,'sale',sid,null,false,emp);
    end if;
    tot := tot + pr*q;
  end loop;
  disc := round(tot*pct/100.0,2);
  update sales set subtotal = tot, discount_amount = disc, total = tot - disc where id = sid;
  return sid;
end $$;

-- البائع هو اللي داخل دايمًا، و p_employee متساب عشان شكل الدالة بس
create or replace function public.app_sell_pay_v3(p_location text, p_items jsonb, p_request uuid, p_employee text default null,
  p_discount_pct numeric default 0, p_pay_method text default 'cash', p_code text default null,
  p_cust_name text default null, p_cust_phone text default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare sid uuid; c customers; s sales; ph text := nullif(site_phone_norm(p_cust_phone),'');
  nm text := left(nullif(trim(coalesce(p_cust_name,'')),''),80); reg boolean; tok text;
begin
  perform need('sell',2); perform need_loc(p_location);
  if p_request is null then raise exception 'رقم العملية ناقص'; end if;
  if ph is not null and ph !~ '^01[0125][0-9]{8}$' then raise exception 'رقم موبايل العميل غير صحيح'; end if;
  perform pg_advisory_xact_lock(hashtext(p_request::text));
  select id into sid from sales where request_id = p_request;
  if not found then
    sid := app_sell_pay_v2(p_location, p_items, p_request, my_name(), p_discount_pct, p_pay_method, p_code);
    if ph is not null then
      select * into c from customers where phone in (ph, '2'||ph) limit 1;
      if not found then
        if nm is null or length(nm) < 2 then raise exception 'اكتب اسم العميل'; end if;
        insert into customers(user_id, name, phone) values (gen_random_uuid(), nm, ph) on conflict (phone) do nothing;
        select * into c from customers where phone = ph;
      end if;
      perform app_customer_code(c.user_id);
      update sales set customer_id = c.user_id, cashback_rate = site_tier_rate(c.points_lifetime) where id = sid;
    end if;
  end if;
  select * into s from sales where id = sid;
  perform need_loc(s.location_id);
  if s.customer_id is null then return jsonb_build_object('sale_id', sid); end if;
  select * into c from customers where user_id = s.customer_id;
  reg := exists(select 1 from auth.users where id = c.user_id);
  if not reg then
    select token into tok from customer_links where customer_id = c.user_id and used_at is null and expires_at > now() + interval '7 days' order by created_at desc limit 1;
    if tok is null then
      tok := replace(gen_random_uuid()::text,'-','');
      insert into customer_links(token, customer_id) values (tok, c.user_id);
    end if;
  end if;
  return jsonb_build_object('sale_id', sid, 'name', c.name, 'phone', c.phone, 'registered', reg, 'token', tok,
    'earned_points', s.points_earned, 'earned_cashback', s.cashback_earned, 'points', c.points_lifetime, 'cashback', c.cashback_balance);
end $$;

create or replace function public.app_customer_find(p_phone text) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare c customers; ph text := site_phone_norm(p_phone);
begin
  perform need('sell',2);
  select * into c from customers where phone in (ph, '2'||ph) limit 1;
  if not found then return jsonb_build_object('found', false); end if;
  return jsonb_build_object('found', true, 'name', c.name, 'points', c.points_lifetime, 'cashback', c.cashback_balance);
end $$;

-- الأذونات
create or replace function public.app_voucher_post(p_kind text, p_items jsonb, p_note text default null::text, p_other text default null::text, p_request uuid default null::uuid, p_supplier text default null::text) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare frm text; tto text; per text;
begin
  if my_role() is null then raise exception 'غير مسموح'; end if;
  if p_kind not in ('issue','receive') then raise exception 'نوع الإذن غير صحيح'; end if;
  perform need(case p_kind when 'issue' then 'move_issue' else 'move_recv' end, 2);
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'مفيش أصناف'; end if;
  per := my_name();
  if p_kind = 'issue' then
    frm := my_loc(); tto := nullif(trim(coalesce(p_other,'')),'');
    if frm is null then raise exception 'حسابك مش مربوط بفرع'; end if;
    if tto is null or tto = frm then raise exception 'اختار الجهة المستلمة'; end if;
    if not exists(select 1 from locations where id = tto) then raise exception 'الجهة مش موجودة'; end if;
  else
    tto := my_loc(); frm := null;
    if tto is null then raise exception 'حسابك مش مربوط بفرع'; end if;
  end if;
  return _voucher_post(p_kind, frm, tto, p_items, p_note, p_request, p_supplier, per);
end $$;

create or replace function public.app_voucher_post_at(p_kind text, p_location text, p_other text, p_items jsonb, p_note text default null::text, p_request uuid default null::uuid, p_supplier text default null::text) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare frm text; tto text; per text;
begin
  if p_kind not in ('issue','receive') then raise exception 'نوع الإذن غير صحيح'; end if;
  perform need(case p_kind when 'issue' then 'move_issue' else 'move_recv' end, 2); perform need_loc(p_location);
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'مفيش أصناف'; end if;
  if p_location is null or not exists(select 1 from locations where id = p_location) then raise exception 'اختار المكان'; end if;
  per := my_name();
  if p_kind = 'issue' then
    frm := p_location; tto := nullif(trim(coalesce(p_other,'')),'');
    if tto is null or tto = frm then raise exception 'اختار الجهة المستلمة'; end if;
    if not exists(select 1 from locations where id = tto) then raise exception 'الجهة مش موجودة'; end if;
  else
    tto := p_location; frm := null;
  end if;
  return _voucher_post(p_kind, frm, tto, p_items, p_note, p_request, p_supplier, per);
end $$;

create or replace function public.app_voucher_reverse(p_request uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v voucher_requests; it record;
begin
  perform need('review',2);
  select * into v from voucher_requests where id = p_request for update;
  if not found then raise exception 'الإذن مش موجود'; end if;
  perform need_loc(coalesce(v.from_location, v.to_location));
  if v.status <> 'posted' then raise exception 'الإذن ده مش منفذ أو اتعكس قبل كده'; end if;
  for it in select * from voucher_request_items where request_id = p_request loop
    if v.kind = 'issue' then
      perform _move(v.to_location, it.product_id, -it.qty, 'adjust', p_request, 'عكس إذن صرف', false, null);
      perform _move(v.from_location, it.product_id, it.qty, 'adjust', p_request, 'عكس إذن صرف', false, null);
    else
      perform _move(v.to_location, it.product_id, -it.qty, 'adjust', p_request, 'عكس إذن استلام', false, null);
    end if;
  end loop;
  update voucher_requests set status = 'reversed', reversed_at = now(), reversed_by = auth.uid() where id = p_request;
  perform _notify('voucher_reversed','عكس إذن','اتعكس إذن '||coalesce(v.employee,''), p_request, coalesce(v.from_location, v.to_location), null);
end $$;

create or replace function public.app_issue(p_from text, p_to text, p_items jsonb, p_note text, p_request uuid default null::uuid) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare tid uuid := gen_random_uuid(); it jsonb; q int; pid uuid;
begin
  perform need('move_issue',2); perform need_loc(p_from);
  if p_from = p_to then raise exception 'اختار فرع مختلف'; end if;
  if jsonb_array_length(p_items)=0 then raise exception 'مفيش أصناف'; end if;
  if p_request is not null then
    perform pg_advisory_xact_lock(hashtext(p_request::text));
    select id into tid from transfers where request_id = p_request;
    if found then return tid; end if;
    tid := gen_random_uuid();
  end if;
  insert into transfers(id,from_location,to_location,user_id,note,request_id) values (tid,p_from,p_to,auth.uid(),p_note,p_request);
  for it in select * from jsonb_array_elements(p_items) loop
    pid := (it->>'product_id')::uuid; q := (it->>'qty')::int;
    if q <= 0 then raise exception 'كمية غير صحيحة'; end if;
    insert into transfer_items(transfer_id,product_id,qty) values (tid,pid,q)
      on conflict (transfer_id,product_id) do update set qty = transfer_items.qty + excluded.qty;
    perform _move(p_from,pid,-q,'issue_out',tid,p_note,false,my_name());
    perform _move(p_to,pid,q,'issue_in',tid,p_note,false,my_name());
  end loop;
  perform _notify('stock_issue','إذن صرف', my_name()||' صرف بضاعة', tid, p_from, null);
  return tid;
end $$;

create or replace function public.app_receive(p_location text, p_items jsonb, p_note text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare it jsonb; q int;
begin
  perform need('move_recv',2); perform need_loc(p_location);
  for it in select * from jsonb_array_elements(p_items) loop
    q := (it->>'qty')::int;
    if q <= 0 then raise exception 'كمية غير صحيحة'; end if;
    perform _move(p_location,(it->>'product_id')::uuid,q,'receive',null,p_note,false,my_name());
  end loop;
  perform _notify('stock_receive','استلام بضاعة', my_name()||' استلم بضاعة', null, p_location, null);
end $$;

-- المرتجع والسحب والمصروف
create or replace function public.app_return_add(p_sale uuid, p_items jsonb, p_note text default null::text, p_request uuid default null::uuid) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare ret uuid := gen_random_uuid(); it jsonb; q int; pid uuid; pr numeric; loc text; pm text; tot numeric := 0;
  sold int; already int; per text; comp record;
begin
  perform need('move_ret',2);
  select location_id, coalesce(pay_method,'cash') into loc, pm from sales where id = p_sale;
  if loc is null then raise exception 'الفاتورة مش موجودة'; end if;
  perform need_loc(loc);
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'اختار الأصناف المرتجعة'; end if;
  per := my_name();
  if p_request is not null then
    perform pg_advisory_xact_lock(hashtext(p_request::text));
    select id into ret from returns where request_id = p_request;
    if found then return ret; end if;
    ret := gen_random_uuid();
  end if;
  insert into returns(id,sale_id,location_id,pay_method,total,note,user_id,employee,status,request_id)
  values (ret,p_sale,loc,pm,0,nullif(trim(coalesce(p_note,'')),''),auth.uid(),per,'posted',p_request);
  for it in select * from jsonb_array_elements(p_items) loop
    pid := (it->>'product_id')::uuid;
    q := (it->>'qty')::int;
    if q is null or q <= 0 then raise exception 'كمية غير صحيحة'; end if;
    select qty, price into sold, pr from sale_items where sale_id = p_sale and product_id = pid;
    if sold is null then raise exception 'الصنف مش في الفاتورة'; end if;
    select coalesce(sum(ri.qty),0) into already from return_items ri join returns r on r.id = ri.return_id
      where r.sale_id = p_sale and r.status = 'posted' and ri.product_id = pid;
    if q > sold - already then raise exception 'المرتجع أكبر من الكمية اللي اتباعت'; end if;
    insert into return_items(return_id,product_id,qty,price) values (ret,pid,q,pr)
      on conflict (return_id,product_id) do update set qty = return_items.qty + excluded.qty;
    if exists(select 1 from bundles where product_id = pid) then
      for comp in select product_id, qty from bundle_items where bundle_id = pid loop
        perform _move(loc, comp.product_id, q*comp.qty, 'return', ret, 'مرتجع عرض', false, per);
      end loop;
    else
      perform _move(loc,pid,q,'return',ret,coalesce(nullif(trim(coalesce(p_note,'')),''),'مرتجع'),false,per);
    end if;
    tot := tot + q*coalesce(pr,0);
  end loop;
  update returns set total = tot where id = ret;
  perform _notify('return','مرتجع', per || ' سجل مرتجع بقيمة ' || round(tot,2) || ' ج.م (' || pm || ')', ret, loc, per);
  return ret;
end $$;

create or replace function public.app_return_cancel(p_return uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare r returns; it record;
begin
  perform need('review',2);
  select * into r from returns where id = p_return for update;
  if not found then raise exception 'المرتجع مش موجود'; end if;
  perform need_loc(r.location_id);
  if r.status <> 'posted' then raise exception 'المرتجع ملغي بالفعل'; end if;
  for it in select * from return_items where return_id = p_return loop
    perform _move(r.location_id, it.product_id, -it.qty, 'adjust', p_return, 'إلغاء مرتجع', false, null);
  end loop;
  update returns set status = 'canceled' where id = p_return;
  perform _notify('return_canceled','إلغاء مرتجع','اتلغى مرتجع بقيمة ' || round(coalesce(r.total,0),2), p_return, r.location_id, null);
end $$;

create or replace function public.app_withdrawal_staff(p_location text, p_kind text, p_items jsonb, p_note text default null::text, p_date date default null::date, p_request uuid default null::uuid) returns uuid
language plpgsql security definer set search_path to 'public' as $$
begin
  perform need('wd',2); perform need_loc(p_location);
  if p_kind not in ('personal','salary') then raise exception 'نوع السحب غير صحيح'; end if;
  if my_role() <> 'manager' and my_staff_name() is null and coalesce((select value from app_settings where key = 'staff_link'),'free_name') = 'linked' then
    raise exception 'حسابك مش مربوط باسمك في قايمة الموظفين، كلم المدير';
  end if;
  return _withdraw_post(p_location, p_kind, auth.uid(), my_name(), p_items, p_note, p_date, p_request);
end $$;

create or replace function public.app_withdrawal_add(p_location text, p_kind text, p_person text, p_items jsonb, p_note text, p_date date, p_request uuid default null::uuid) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare wid uuid := gen_random_uuid(); it jsonb; q int; pid uuid; un text; per text;
begin
  if my_role() is distinct from 'manager' then raise exception 'السحب للمدير بس'; end if;
  if p_kind not in ('personal','salary') then raise exception 'نوع السحب غير صحيح'; end if;
  if p_items is null or jsonb_array_length(p_items)=0 then raise exception 'مفيش أصناف'; end if;
  per := nullif(trim(coalesce(p_person,'')),'');
  if p_kind='salary' and per is null then raise exception 'اكتب اسم الموظف'; end if;
  if p_request is not null then
    perform pg_advisory_xact_lock(hashtext(p_request::text));
    select id into wid from withdrawals where request_id = p_request;
    if found then return wid; end if;
    wid := gen_random_uuid();
  end if;
  un := my_name();
  insert into withdrawals(id,location_id,kind,person,note,wdate,request_id,user_id,recorded_by)
    values (wid,p_location,p_kind,per,nullif(trim(coalesce(p_note,'')),''),coalesce(p_date,(now() at time zone 'Africa/Cairo')::date),p_request,auth.uid(),un);
  for it in select * from jsonb_array_elements(p_items) loop
    pid := (it->>'product_id')::uuid; q := (it->>'qty')::int;
    if q is null or q <= 0 then raise exception 'كمية غير صحيحة'; end if;
    insert into withdrawal_items(withdrawal_id,product_id,qty) values (wid,pid,q)
      on conflict (withdrawal_id,product_id) do update set qty = withdrawal_items.qty + excluded.qty;
    perform _move(p_location,pid,-q,'withdrawal',wid,
      coalesce(nullif(trim(coalesce(p_note,'')),''),case p_kind when 'salary' then 'سحب جزء من المرتب' else 'استخدام شخصي' end),false,un);
  end loop;
  perform _notify('withdrawal_add','سحب منتجات', un||' سجل سحب'||coalesce(' لـ '||per,''), wid, p_location, un);
  return wid;
end $$;

create or replace function public.app_add_expense(p_location text, p_kind text, p_amount numeric, p_details text, p_date date, p_request uuid default null::uuid) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare eid uuid := gen_random_uuid();
begin
  perform need('exp',2);
  perform need_loc(p_location);
  if p_kind not in ('expense','personal','withdrawal') then raise exception 'نوع غير صحيح'; end if;
  if p_amount is null or p_amount<=0 then raise exception 'المبلغ غير صحيح'; end if;
  if p_request is not null then
    perform pg_advisory_xact_lock(hashtext(p_request::text));
    select id into eid from expenses where request_id = p_request;
    if found then return eid; end if;
    eid := gen_random_uuid();
  end if;
  insert into expenses(id,location_id,kind,amount,details,expense_date,recorded_by,request_id,user_id)
    values (eid,p_location,p_kind,p_amount,nullif(trim(coalesce(p_details,'')),''),coalesce(p_date,(now() at time zone 'Africa/Cairo')::date),my_name(),p_request,auth.uid());
  return eid;
end $$;

-- تعديل الفواتير من صفحة التقرير
create or replace function public.app_sale_item_set(p_sale uuid, p_product uuid, p_new_product uuid, p_qty integer, p_price numeric) returns void
language plpgsql security definer set search_path to 'public' as $$
declare loc text; oq int; np uuid; nq int; pr numeric;
begin
  perform need('rep',2);
  select location_id into loc from sales where id=p_sale;
  if loc is null then raise exception 'الفاتورة مش موجودة'; end if;
  perform need_loc(loc);
  select qty into oq from sale_items where sale_id=p_sale and product_id=p_product;
  if oq is null then raise exception 'الصنف مش في الفاتورة'; end if;
  np := coalesce(p_new_product,p_product); nq := greatest(coalesce(p_qty,oq),0); pr := coalesce(p_price,0);
  if nq=0 then
    delete from sale_items where sale_id=p_sale and product_id=p_product;
    perform _move(loc,p_product,oq,'adjust',p_sale,'تعديل فاتورة: حذف صنف',false,null);
  elsif np=p_product then
    update sale_items set qty=nq, price=pr where sale_id=p_sale and product_id=p_product;
    if nq<>oq then perform _move(loc,p_product,oq-nq,'adjust',p_sale,'تعديل فاتورة',false,null); end if;
  else
    delete from sale_items where sale_id=p_sale and product_id=p_product;
    insert into sale_items(sale_id,product_id,qty,price) values (p_sale,np,nq,pr)
      on conflict (sale_id,product_id) do update set qty=sale_items.qty+excluded.qty, price=excluded.price;
    perform _move(loc,p_product,oq,'adjust',p_sale,'تعديل فاتورة: تغيير صنف',false,null);
    perform _move(loc,np,-nq,'adjust',p_sale,'تعديل فاتورة: تغيير صنف',false,null);
  end if;
  update sales set total=(select coalesce(sum(qty*price),0) from sale_items where sale_id=p_sale) where id=p_sale;
  perform _notify_sale_edit(p_sale, loc);
end $$;

create or replace function public.app_sale_item_set_disc(p_sale uuid, p_product uuid, p_new_product uuid, p_qty integer, p_price numeric) returns void
language plpgsql security definer set search_path to 'public' as $$
declare loc text; oq int; np uuid; nq int; pr numeric; sub numeric; pct numeric;
begin
  perform need('rep',2);
  select location_id, coalesce(discount_pct,0) into loc, pct from sales where id=p_sale;
  if loc is null then raise exception 'الفاتورة مش موجودة'; end if;
  perform need_loc(loc);
  select qty into oq from sale_items where sale_id=p_sale and product_id=p_product;
  if oq is null then raise exception 'الصنف مش في الفاتورة'; end if;
  np := coalesce(p_new_product,p_product); nq := greatest(coalesce(p_qty,oq),0); pr := coalesce(p_price,0);
  if nq=0 then
    delete from sale_items where sale_id=p_sale and product_id=p_product;
    perform _move(loc,p_product,oq,'adjust',p_sale,'تعديل فاتورة: حذف صنف',false,null);
  elsif np=p_product then
    update sale_items set qty=nq, price=pr where sale_id=p_sale and product_id=p_product;
    if nq<>oq then perform _move(loc,p_product,oq-nq,'adjust',p_sale,'تعديل فاتورة',false,null); end if;
  else
    delete from sale_items where sale_id=p_sale and product_id=p_product;
    insert into sale_items(sale_id,product_id,qty,price) values (p_sale,np,nq,pr)
      on conflict (sale_id,product_id) do update set qty=sale_items.qty+excluded.qty, price=excluded.price;
    perform _move(loc,p_product,oq,'adjust',p_sale,'تعديل فاتورة: تغيير صنف',false,null);
    perform _move(loc,np,-nq,'adjust',p_sale,'تعديل فاتورة: تغيير صنف',false,null);
  end if;
  select coalesce(sum(qty*price),0) into sub from sale_items where sale_id=p_sale;
  update sales set subtotal=sub, discount_amount=round(sub*pct/100.0,2), total=sub-round(sub*pct/100.0,2) where id=p_sale;
  perform _notify_sale_edit(p_sale, loc);
end $$;

create or replace function public.app_sale_update(p_sale uuid, p_local text, p_employee text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare ts timestamptz; loc text;
begin
  perform need('rep',2);
  select location_id into loc from sales where id=p_sale;
  if loc is null then raise exception 'الفاتورة مش موجودة'; end if;
  perform need_loc(loc);
  if p_local is not null and trim(p_local)<>'' then
    ts := (trim(p_local)::timestamp) at time zone 'Africa/Cairo';
    update sales set created_at=ts where id=p_sale;
    update movements set created_at=ts where ref=p_sale and kind='sale';
  end if;
  if p_employee is not null then
    update sales set employee=nullif(trim(p_employee),'') where id=p_sale;
    update movements set employee=nullif(trim(p_employee),'') where ref=p_sale and kind='sale';
  end if;
  perform _notify_sale_edit(p_sale, loc);
end $$;

create or replace function public.app_sale_delete(p_sale uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare loc text; tot numeric; it record;
begin
  perform need('rep',3);
  select location_id, total into loc, tot from sales where id=p_sale;
  if loc is null then raise exception 'الفاتورة مش موجودة'; end if;
  perform need_loc(loc);
  for it in select * from sale_items where sale_id=p_sale loop
    perform _move(loc,it.product_id,it.qty,'adjust',p_sale,'حذف فاتورة',false,null);
  end loop;
  delete from sale_items where sale_id=p_sale;
  delete from movements where ref=p_sale and kind='sale';
  delete from sales where id=p_sale;
  perform _notify('sale_edit','حذف فاتورة', my_name()||' مسح فاتورة '||upper(right(p_sale::text,6))||' بقيمة '||round(coalesce(tot,0),2)||' ج.م', p_sale, loc, null);
end $$;

-- الرصيد والأصناف
create or replace function public._set_balance(p_location text, p_product uuid, p_qty integer, p_note text) returns int
language plpgsql security definer set search_path to 'public' as $$
declare cur int;
begin
  perform need('all',2); perform need_loc(p_location);
  if p_qty is null or p_qty < 0 then raise exception 'كمية غير صحيحة'; end if;
  insert into stock(location_id,product_id,qty) values (p_location,p_product,0) on conflict do nothing;
  select qty into cur from stock where location_id=p_location and product_id=p_product for update;
  if p_qty <> cur then perform _move(p_location,p_product,p_qty-cur,'adjust',null,coalesce(p_note,'جرد')); end if;
  return cur;
end $$;
create or replace function public.app_set_balance(p_location text, p_product uuid, p_qty integer, p_note text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare cur int := _set_balance(p_location, p_product, p_qty, p_note);
begin
  if cur <> p_qty then
    perform _notify('balance_edit','تعديل رصيد', my_name()||' غيّر رصيد '||(select name||coalesce(' '||size_label,'') from products where id = p_product)||' من '||cur||' لـ '||p_qty, p_product, p_location, null);
  end if;
end $$;

create or replace function public.app_import_stock(p_rows jsonb) returns integer
language plpgsql security definer set search_path to 'public' as $$
declare r jsonb; pid uuid; n int := 0;
begin
  perform need('all',2);
  for r in select * from jsonb_array_elements(p_rows) loop
    select id into pid from products where code = r->>'code';
    if pid is null then raise exception 'كود غير موجود: %', r->>'code'; end if;
    perform _set_balance(r->>'location_id', pid, (r->>'qty')::int, 'رصيد افتتاحي');
    n := n + 1;
  end loop;
  perform _notify('balance_edit','رفع أرصدة من ملف', my_name()||' رفع أرصدة '||n||' صنف', null, null, null);
  return n;
end $$;

create or replace function public.app_import_products(p_rows jsonb) returns integer
language plpgsql security definer set search_path to 'public' as $$
declare r jsonb; n int := 0;
begin
  perform need('prod',2);
  for r in select * from jsonb_array_elements(p_rows) loop
    insert into products(code,name,size_label,category,price)
      values (r->>'code', coalesce(nullif(r->>'name',''),'بدون اسم'), nullif(r->>'size_label',''), nullif(r->>'category',''), nullif(r->>'price','')::numeric)
    on conflict (code) do update set
      name = coalesce(nullif(r->>'name',''), products.name),
      size_label = coalesce(nullif(r->>'size_label',''), products.size_label),
      category = coalesce(nullif(r->>'category',''), products.category),
      price = coalesce(nullif(r->>'price','')::numeric, products.price);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.app_product_save(p_id uuid, p_name text, p_code text, p_price numeric, p_size text, p_category text, p_active boolean) returns void
language plpgsql security definer set search_path to 'public' as $$
declare act boolean;
begin
  perform need('prod',2);
  select active into act from products where id = p_id;
  if not found then raise exception 'الصنف مش موجود'; end if;
  -- إيقاف الصنف أو تشغيله زي المسح
  if p_active <> act then perform need('prod',3); end if;
  if coalesce(trim(p_name),'') = '' then raise exception 'الاسم مطلوب'; end if;
  if coalesce(trim(p_code),'') = '' then raise exception 'الكود مطلوب'; end if;
  update products set name = trim(p_name), code = trim(p_code), price = p_price, size_label = p_size,
    category = p_category, active = coalesce(p_active, active)
  where id = p_id;
end $$;

create or replace function public.app_update_product(p_id uuid, p_price numeric, p_name text, p_code text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  perform need('prod',2);
  update products set price = p_price, name = coalesce(nullif(p_name,''),name), code = coalesce(nullif(p_code,''),code) where id = p_id;
end $$;

-- الموقع والعملاء والإعدادات
create or replace function public.app_customer_save(p_id uuid, p_name text, p_phone text, p_address text) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare ph text := regexp_replace(coalesce(p_phone,''),'\D','','g'); cid uuid := p_id; nm text := nullif(trim(coalesce(p_name,'')),'');
begin
  perform need('cust',2);
  if length(ph) < 8 then raise exception 'رقم التليفون غير صحيح'; end if;
  if nm is null then raise exception 'الاسم مطلوب'; end if;
  if cid is null then
    if exists(select 1 from customers where phone = ph) then raise exception 'الرقم ده متسجل لعميل تاني'; end if;
    insert into customers(user_id, name, phone, address, created_at, updated_at)
    values (gen_random_uuid(), nm, ph, nullif(trim(coalesce(p_address,'')),''), now(), now()) returning user_id into cid;
  else
    if exists(select 1 from customers where phone = ph and user_id <> cid) then raise exception 'الرقم ده متسجل لعميل تاني'; end if;
    update customers set name = nm, phone = ph, address = nullif(trim(coalesce(p_address,'')),''), updated_at = now() where user_id = cid;
    if not found then raise exception 'العميل مش موجود'; end if;
  end if;
  return cid;
end $$;

create or replace function public.app_customer_code(p_id uuid) returns text
language plpgsql security definer set search_path to 'public' as $$
declare c text; tries int := 0;
begin
  if my_perm('cust') < 1 and my_perm('sell') < 2 then raise exception 'غير مسموح'; end if;
  select code into c from customers where user_id = p_id;
  if not found then raise exception 'العميل مش موجود'; end if;
  if c is not null and length(c) > 0 then return c; end if;
  loop
    tries := tries + 1;
    c := upper(substr(md5(random()::text || p_id::text || tries::text),1,6));
    exit when not exists(select 1 from customers where upper(code) = c);
    if tries > 20 then raise exception 'مش قادر يعمل كود، جرب تاني'; end if;
  end loop;
  update customers set code = c, updated_at = now() where user_id = p_id;
  return c;
end $$;

create or replace function public.pos_feedback_done(p_id uuid, p_done boolean default true) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  perform need('fb',2);
  update site_feedback set status = case when p_done then 'done' else 'new' end,
    done_at = case when p_done then now() end, done_by = case when p_done then auth.uid() end where id = p_id;
  if not found then raise exception 'الرسالة مش موجودة'; end if;
end $$;

create or replace function public.pos_review_save(p_id uuid, p_product uuid, p_name text, p_body text, p_image text, p_link text, p_stars integer, p_active boolean default true) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare rid uuid := p_id; b text := nullif(trim(coalesce(p_body,'')),''); i text := nullif(trim(coalesce(p_image,'')),''); l text := nullif(trim(coalesce(p_link,'')),'');
begin
  perform need('revs',2);
  if b is null and i is null then raise exception 'اكتب التعليق أو ضيف صورته'; end if;
  if l is not null and l !~* '^https?://' then raise exception 'الرابط لازم يبدأ بـ https://'; end if;
  if rid is null then
    insert into site_reviews(product_id, name, body, image, link, stars, active, created_by)
    values (p_product, nullif(trim(coalesce(p_name,'')),''), b, i, l, p_stars, coalesce(p_active,true), auth.uid()) returning id into rid;
  else
    update site_reviews set product_id = p_product, name = nullif(trim(coalesce(p_name,'')),''), body = b, image = i, link = l, stars = p_stars, active = coalesce(p_active,true) where id = rid;
    if not found then raise exception 'الرأي مش موجود'; end if;
  end if;
  return rid;
end $$;

create or replace function public.pos_review_delete(p_id uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  perform need('revs',3);
  delete from site_reviews where id = p_id;
end $$;

create or replace function public.pos_order_confirm(p_order uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  perform need('ord',2);
  update orders set status='confirmed', confirmed_at=now(), confirmed_by=auth.uid()
   where id = p_order and status = 'new';
  if not found then raise exception 'الطلب مش في حالة جديد'; end if;
  perform _notify('site_order','تم تأكيد طلب #'||(select order_no from orders where id=p_order),'الطلب جاهز للتجهيز', p_order, 'main', null, 'manager', null);
end $$;

create or replace function public.pos_order_out(p_order uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  perform need('ord',2);
  update orders set status='out_for_delivery' where id = p_order and status in ('new','confirmed');
  if not found then raise exception 'الطلب مش قابل للخروج للتوصيل'; end if;
end $$;

create or replace function public.pos_order_deliver(p_order uuid) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare o orders; it record; comp record; sid uuid := gen_random_uuid();
        rate numeric; earn numeric; pts numeric; bal numeric;
begin
  perform need('ord',2);
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if o.status not in ('new','confirmed','out_for_delivery') then raise exception 'الطلب مش قابل للتسليم في حالته الحالية'; end if;

  insert into sales(id, location_id, user_id, total, request_id, employee, subtotal, discount_pct, discount_amount, pay_method)
  values (sid, 'main', auth.uid(), o.total, null, 'الموقع #'||o.order_no, o.total, 0, 0, 'cash');

  for it in select * from order_items where order_id = p_order loop
    insert into sale_items(sale_id, product_id, qty, price) values (sid, it.product_id, it.qty, it.unit_price)
      on conflict (sale_id, product_id) do update set qty = sale_items.qty + excluded.qty;
    if exists(select 1 from bundles where product_id = it.product_id) then
      for comp in select product_id, qty from bundle_items where bundle_id = it.product_id loop
        perform _move('main', comp.product_id, -(it.qty*comp.qty), 'sale', sid, 'عرض - طلب موقع #'||o.order_no, false, 'الموقع');
      end loop;
    else
      perform _move('main', it.product_id, -it.qty, 'sale', sid, 'طلب موقع #'||o.order_no, false, 'الموقع');
    end if;
  end loop;
  if o.gift_product_id is not null then
    perform _move('main', o.gift_product_id, -1, 'sale', sid, 'هدية طلب موقع #'||o.order_no, false, 'الموقع');
  end if;

  if o.customer_id is not null then
    select points_lifetime, cashback_balance into pts, bal from customers where user_id = o.customer_id for update;
    rate := site_tier_rate(pts);
    earn := round((o.subtotal - o.discount) * rate, 2);
    update orders set status='delivered', delivered_at=now(), sale_id=sid, cashback_earned=earn, points_earned=(o.subtotal - o.discount)
      where id = p_order;
    if earn > 0 then
      insert into cashback_ledger(customer_id, order_id, kind, amount, points, balance_after, note)
      values (o.customer_id, p_order, 'earn', earn, (o.subtotal - o.discount), coalesce(bal,0)+earn, 'كاش باك طلب #'||o.order_no);
    end if;
    update customers set cashback_balance = coalesce(bal,0)+earn, points_lifetime = coalesce(pts,0)+(o.subtotal - o.discount), updated_at=now()
      where user_id = o.customer_id;
  else
    update orders set status='delivered', delivered_at=now(), sale_id=sid where id = p_order;
  end if;
  return sid;
end $$;

create or replace function public.pos_order_cancel(p_order uuid, p_reason text default null::text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare o orders; bal numeric;
begin
  perform need('ord',2);
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if o.status = 'delivered' then raise exception 'الطلب اتسلم - استخدم مرتجع'; end if;
  if o.status = 'cancelled' then return; end if;
  if o.cashback_used > 0 and o.customer_id is not null then
    select cashback_balance into bal from customers where user_id = o.customer_id for update;
    insert into cashback_ledger(customer_id, order_id, kind, amount, points, balance_after, note)
    values (o.customer_id, p_order, 'reverse', o.cashback_used, 0, coalesce(bal,0)+o.cashback_used, 'إلغاء طلب #'||o.order_no||coalesce(' - '||p_reason,''));
    update customers set cashback_balance = coalesce(bal,0)+o.cashback_used, updated_at=now() where user_id = o.customer_id;
  end if;
  update orders set status='cancelled', cancelled_at=now(), cancelled_by=auth.uid(), note = coalesce(note,'')||case when p_reason is null then '' else ' | إلغاء: '||p_reason end where id = p_order;
end $$;

create or replace function public.app_setting_set(p_key text, p_value text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if my_perm('set') < 2 and not (p_key = 'site_shipping_zones' and my_perm('zones') >= 2) then raise exception 'غير مسموح'; end if;
  if p_key = 'daily_sales_hour' and coalesce(p_value,'') !~ '^([01]?[0-9]|2[0-3])$' then raise exception 'الساعة من ٠ لـ ٢٣'; end if;
  insert into app_settings(key,value,updated_at) values (p_key,p_value,now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;

create or replace function public.app_set_setting(p_key text, p_value text) returns void
language sql security definer set search_path to 'public' as $$ select app_setting_set(p_key, p_value) $$;

create or replace function public.app_add_staff(p_location text, p_name text) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare nid uuid := gen_random_uuid(); nm text := trim(coalesce(p_name,''));
begin
  perform need('people',2); perform need_loc(p_location);
  if nm='' then raise exception 'اكتب الاسم'; end if;
  insert into staff(id,location_id,name) values (nid,p_location,nm)
    on conflict (location_id,name) do update set active=true
    returning id into nid;
  return nid;
end $$;

create or replace function public.app_update_staff(p_id uuid, p_name text, p_active boolean) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  perform need('people',2); perform need_loc((select location_id from staff where id = p_id));
  update staff set name=coalesce(nullif(trim(coalesce(p_name,'')),''),name), active=coalesce(p_active,active) where id=p_id;
end $$;

create or replace function public.app_notif_read(p_ids uuid[] default null::uuid[]) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if my_role() is distinct from 'manager' then raise exception 'غير مسموح'; end if;
  insert into notif_reads(user_id, notification_id) select auth.uid(), id from notifications where p_ids is null or id = any(p_ids) on conflict do nothing;
  update notifications set read_at = now() where read_at is null and (p_ids is null or id = any(p_ids));
end $$;

-- التقارير: صفحة التقرير، وفروع الشخص بس
create or replace function public.app_day_sales(p_location text, p_date date) returns TABLE(sale_id uuid, at timestamp with time zone, loc text, employee text, qty bigint, total numeric, items text)
language sql stable security definer set search_path to 'public' as $$
  with r as (select (p_date::timestamp at time zone 'Africa/Cairo') as a,
                    ((p_date::timestamp at time zone 'Africa/Cairo') + interval '1 day') as b)
  select s.id, s.created_at, s.location_id, s.employee,
         coalesce(sum(si.qty),0)::bigint, s.total,
         string_agg(p.code||' '||p.name||coalesce(' '||p.size_label,'')||' ×'||si.qty, ' · ' order by p.code)
  from sales s
  left join sale_items si on si.sale_id=s.id
  left join products p on p.id=si.product_id, r
  where s.created_at >= r.a and s.created_at < r.b
    and (select my_perm('rep')) >= 1 and s.location_id = any((select my_locs())::text[])
    and (p_location is null or s.location_id=p_location)
  group by s.id, s.created_at, s.location_id, s.employee, s.total
  order by s.created_at desc
$$;

create or replace function public.app_day_sales2(p_location text, p_date date) returns TABLE(sale_id uuid, at timestamp with time zone, loc text, employee text, qty bigint, subtotal numeric, discount numeric, total numeric, items text)
language sql stable security definer set search_path to 'public' as $$
  with r as (select (p_date::timestamp at time zone 'Africa/Cairo') as a,
                    ((p_date::timestamp at time zone 'Africa/Cairo') + interval '1 day') as b)
  select s.id, s.created_at, s.location_id, s.employee,
         coalesce(sum(si.qty),0)::bigint, coalesce(s.subtotal,s.total), coalesce(s.discount_amount,0), s.total,
         string_agg(p.code||' '||p.name||coalesce(' '||p.size_label,'')||' ×'||si.qty, ' · ' order by p.code)
  from sales s left join sale_items si on si.sale_id=s.id left join products p on p.id=si.product_id, r
  where s.created_at >= r.a and s.created_at < r.b
    and (select my_perm('rep')) >= 1 and s.location_id = any((select my_locs())::text[])
    and (p_location is null or s.location_id=p_location)
  group by s.id, s.created_at, s.location_id, s.employee, s.subtotal, s.discount_amount, s.total
  order by s.created_at desc
$$;

create or replace function public.app_discount_report(p_year integer, p_month integer) returns TABLE(location_id text, bills bigint, gross numeric, discount numeric, net numeric)
language sql stable security definer set search_path to 'public' as $$
  with r as (select make_timestamptz(p_year,p_month,1,0,0,0,'Africa/Cairo') as a,
                    make_timestamptz(p_year,p_month,1,0,0,0,'Africa/Cairo') + interval '1 month' as b)
  select s.location_id, count(*), coalesce(sum(coalesce(s.subtotal,s.total)),0)::numeric(12,2),
         coalesce(sum(s.discount_amount),0)::numeric(12,2), coalesce(sum(s.total),0)::numeric(12,2)
  from sales s, r
  where s.created_at >= r.a and s.created_at < r.b and (select my_perm('rep')) >= 1 and s.location_id = any((select my_locs())::text[])
  group by 1
$$;

create or replace function public.app_expense_report(p_year integer, p_month integer) returns TABLE(location_id text, kind text, total numeric, n bigint)
language sql stable security definer set search_path to 'public' as $$
  with r as (select (make_timestamptz(p_year,p_month,1,0,0,0,'Africa/Cairo'))::date as a,
                    (make_timestamptz(p_year,p_month,1,0,0,0,'Africa/Cairo') + interval '1 month')::date as b)
  select e.location_id, e.kind, sum(e.amount), count(*) from expenses e, r
  where e.expense_date >= r.a and e.expense_date < r.b
    and (select my_perm('rep')) >= 1 and e.location_id = any((select my_locs())::text[])
  group by 1,2
$$;

create or replace function public.app_staff_report(p_year integer, p_month integer) returns TABLE(location_id text, employee text, day date, bills bigint, qty bigint, revenue numeric)
language sql stable security definer set search_path to 'public' as $$
  with r as (select make_timestamptz(p_year,p_month,1,0,0,0,'Africa/Cairo') as a,
                    make_timestamptz(p_year,p_month,1,0,0,0,'Africa/Cairo') + interval '1 month' as b)
  select sa.location_id, coalesce(nullif(sa.employee,''),'بدون اسم'),
         (sa.created_at at time zone 'Africa/Cairo')::date,
         count(distinct sa.id), sum(si.qty), sum(si.qty*si.price)
  from sales sa join sale_items si on si.sale_id=sa.id, r
  where sa.created_at >= r.a and sa.created_at < r.b
    and (select my_perm('rep')) >= 1 and sa.location_id = any((select my_locs())::text[])
  group by 1,2,3
$$;

create or replace function public.app_staff_report2(p_year integer, p_month integer) returns TABLE(location_id text, employee text, day date, bills bigint, qty bigint, gross numeric, discount numeric, net numeric)
language sql stable security definer set search_path to 'public' as $$
  with r as (select make_timestamptz(p_year,p_month,1,0,0,0,'Africa/Cairo') as a,
                    make_timestamptz(p_year,p_month,1,0,0,0,'Africa/Cairo') + interval '1 month' as b),
  s as (select sa.id, sa.location_id, coalesce(nullif(sa.employee,''),'بدون اسم') emp,
               (sa.created_at at time zone 'Africa/Cairo')::date d,
               coalesce(sa.subtotal, sa.total) gross, coalesce(sa.discount_amount,0) disc, sa.total net,
               (select coalesce(sum(si.qty),0) from sale_items si where si.sale_id=sa.id) q
        from sales sa, r
        where sa.created_at >= r.a and sa.created_at < r.b
          and (select my_perm('rep')) >= 1 and sa.location_id = any((select my_locs())::text[]))
  select location_id, emp, d, count(*)::bigint, sum(q)::bigint,
         sum(gross)::numeric(12,2), sum(disc)::numeric(12,2), sum(net)::numeric(12,2)
  from s group by 1,2,3
$$;

create or replace function public.app_withdrawal_report(p_year integer, p_month integer) returns TABLE(location_id text, kind text, person text, n bigint, qty bigint)
language sql stable security definer set search_path to 'public' as $$
  with r as (select (make_timestamptz(p_year,p_month,1,0,0,0,'Africa/Cairo'))::date as a,
                    (make_timestamptz(p_year,p_month,1,0,0,0,'Africa/Cairo') + interval '1 month')::date as b)
  select w.location_id, w.kind, coalesce(w.person,'-'), count(distinct w.id), coalesce(sum(i.qty),0)
  from withdrawals w left join withdrawal_items i on i.withdrawal_id=w.id, r
  where w.wdate >= r.a and w.wdate < r.b and (select my_perm('rep')) >= 1 and w.location_id = any((select my_locs())::text[])
  group by 1,2,3
$$;

create or replace function public.app_month_report(p_year integer, p_month integer) returns TABLE(location_id text, product_id uuid, sold_qty bigint, revenue numeric, balance integer)
language sql stable security definer set search_path to 'public' as $$
  with r as (select (make_timestamptz(p_year,p_month,1,0,0,0,'Africa/Cairo')) as a,
                    (make_timestamptz(p_year,p_month,1,0,0,0,'Africa/Cairo') + interval '1 month') as b),
  s as (select sa.location_id, si.product_id, sum(si.qty) q, sum(si.qty*si.price) v
        from sales sa join sale_items si on si.sale_id=sa.id, r
        where sa.created_at >= r.a and sa.created_at < r.b
          and (select my_perm('rep')) >= 1 and sa.location_id = any((select my_locs())::text[])
        group by 1,2)
  select coalesce(s.location_id, st.location_id), coalesce(s.product_id, st.product_id),
         coalesce(s.q,0), coalesce(s.v,0), coalesce(st.qty,0)
  from s full join (select * from stock where (select my_perm('rep')) >= 1 and stock.location_id = any((select my_locs())::text[])) st
    on st.location_id=s.location_id and st.product_id=s.product_id
$$;

-- ========== ٨) اللي بيتقري مباشرة من الجداول ==========
-- (select ...) عشان الصلاحية تتحسب مرة واحدة للاستعلام، مش مع كل صف
drop policy if exists p_set on public.app_settings;
create policy p_set on public.app_settings for select to authenticated using ((select my_role()) is not null);
drop policy if exists p_stock on public.stock;
create policy p_stock on public.stock for select to authenticated using (location_id = any((select my_locs())::text[])
  and (select greatest(my_perm('stock'),my_perm('all'),my_perm('sell'),my_perm('move_recv'),my_perm('move_issue'),my_perm('move_ret'),my_perm('wd'),my_perm('ord'),my_perm('rep'))) >= 1);
drop policy if exists p_sales on public.sales;
create policy p_sales on public.sales for select to authenticated using (location_id = any((select my_locs())::text[])
  and (select greatest(my_perm('sell'),my_perm('move_ret'),my_perm('review'),my_perm('rep'),my_perm('log'))) >= 1);
drop policy if exists p_sitems on public.sale_items;
create policy p_sitems on public.sale_items for select to authenticated using (exists(select 1 from public.sales s where s.id = sale_items.sale_id));
-- حركات الشخص نفسه بتبان له حتى من غير صفحة الحركة
drop policy if exists p_mov on public.movements;
create policy p_mov on public.movements for select to authenticated using (((select my_perm('log')) >= 1 and location_id = any((select my_locs())::text[]))
  or (user_id = (select auth.uid()) and (select my_role()) is not null));
drop policy if exists p_exp on public.expenses;
create policy p_exp on public.expenses for select to authenticated using ((select greatest(my_perm('exp'),my_perm('rep'))) >= 1 and location_id = any((select my_locs())::text[]));
drop policy if exists p_wd on public.withdrawals;
create policy p_wd on public.withdrawals for select to authenticated using (((select greatest(my_perm('wd'),my_perm('rep'),my_perm('review'))) >= 1 and location_id = any((select my_locs())::text[]))
  or ((select auth.uid()) in (user_id, person_id) and (select my_role()) is not null));
drop policy if exists p_wdi on public.withdrawal_items;
create policy p_wdi on public.withdrawal_items for select to authenticated using (exists(select 1 from public.withdrawals w where w.id = withdrawal_items.withdrawal_id));
drop policy if exists p_vr on public.voucher_requests;
create policy p_vr on public.voucher_requests for select to authenticated using (((select greatest(my_perm('move_recv'),my_perm('move_issue'),my_perm('review'),my_perm('log'))) >= 1
    and (from_location = any((select my_locs())::text[]) or to_location = any((select my_locs())::text[])))
  or (user_id = (select auth.uid()) and (select my_role()) is not null));
drop policy if exists p_vri on public.voucher_request_items;
create policy p_vri on public.voucher_request_items for select to authenticated using (exists(select 1 from public.voucher_requests r where r.id = voucher_request_items.request_id));
drop policy if exists p_tr on public.transfers;
create policy p_tr on public.transfers for select to authenticated using ((select greatest(my_perm('move_recv'),my_perm('move_issue'),my_perm('review'),my_perm('log'))) >= 1
  and (from_location = any((select my_locs())::text[]) or to_location = any((select my_locs())::text[])));
drop policy if exists p_titems on public.transfer_items;
create policy p_titems on public.transfer_items for select to authenticated using (exists(select 1 from public.transfers t where t.id = transfer_items.transfer_id));
drop policy if exists p_ret on public.returns;
create policy p_ret on public.returns for select to authenticated using ((select greatest(my_perm('move_ret'),my_perm('review'),my_perm('rep'),my_perm('log'))) >= 1 and location_id = any((select my_locs())::text[]));
drop policy if exists p_reti on public.return_items;
create policy p_reti on public.return_items for select to authenticated using (exists(select 1 from public.returns r where r.id = return_items.return_id));
drop policy if exists p_staff on public.staff;
create policy p_staff on public.staff for select to authenticated using (location_id = any((select my_locs())::text[]));
drop policy if exists p_prof on public.profiles;
create policy p_prof on public.profiles for select to authenticated using (user_id = (select auth.uid()) or public.can_person(user_id::text, 1));
-- العميل بيشوف بياناته بس. الكتابة المباشرة على العملاء (فيها رصيد ونقاط) للمدير زي ما هي
drop policy if exists customers_own on public.customers;
create policy customers_own on public.customers for select to authenticated using (user_id = (select auth.uid()) or (select my_perm('cust')) >= 1);
drop policy if exists cashback_read on public.cashback_ledger;
create policy cashback_read on public.cashback_ledger for select to authenticated using (customer_id = (select auth.uid()) or (select my_perm('cust')) >= 1);
drop policy if exists p_clevw on public.customer_levels;
create policy p_clevw on public.customer_levels for all to authenticated using ((select my_perm('set')) >= 2) with check ((select my_perm('set')) >= 2);
-- صفحة الاستلام محتاجة أسماء الموردين
drop policy if exists p_sup on public.suppliers;
create policy p_sup on public.suppliers for select to authenticated using ((select greatest(my_perm('sup'),my_perm('move_recv'))) >= 1);
drop policy if exists p_supw on public.suppliers;
create policy p_supw on public.suppliers for all to authenticated using ((select my_perm('sup')) >= 2) with check ((select my_perm('sup')) >= 2);
drop policy if exists p_supi on public.supplier_items;
create policy p_supi on public.supplier_items for select to authenticated using ((select greatest(my_perm('sup'),my_perm('move_recv'))) >= 1);
drop policy if exists p_supiw on public.supplier_items;
create policy p_supiw on public.supplier_items for all to authenticated using ((select my_perm('sup')) >= 2) with check ((select my_perm('sup')) >= 2);
drop policy if exists orders_read on public.orders;
create policy orders_read on public.orders for select to authenticated using (customer_id = (select auth.uid()) or (select my_perm('ord')) >= 1);
drop policy if exists order_items_read on public.order_items;
create policy order_items_read on public.order_items for select to authenticated using (exists(select 1 from public.orders o where o.id = order_items.order_id));
drop policy if exists site_feedback_mgr on public.site_feedback;
create policy site_feedback_mgr on public.site_feedback for select to authenticated using ((select my_perm('fb')) >= 1);
drop policy if exists site_reviews_mgr on public.site_reviews;
create policy site_reviews_mgr on public.site_reviews for select to authenticated using ((select my_perm('revs')) >= 1);
drop policy if exists p_notif on public.notifications;
create policy p_notif on public.notifications for select to authenticated using ((select my_perm('notif')) >= 1
  and (target_user = (select auth.uid()) or (target_user is null and (location_id = any((select my_locs())::text[]) or (location_id is null and (select my_all_locs()))))));

-- صور الموظفين: خاصة، كل واحد في فولدر باسمه
do $$ begin
  if to_regclass('storage.objects') is null then return; end if;
  insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values ('staff-photos','staff-photos',false,1048576,array['image/webp','image/jpeg'])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  drop policy if exists staff_photos_read on storage.objects;
  create policy staff_photos_read on storage.objects for select to authenticated using (bucket_id = 'staff-photos' and public.can_person((storage.foldername(name))[1], 1));
  drop policy if exists staff_photos_add on storage.objects;
  create policy staff_photos_add on storage.objects for insert to authenticated with check (bucket_id = 'staff-photos'
    and (((storage.foldername(name))[1] = auth.uid()::text and public.my_role() is not null) or public.can_person((storage.foldername(name))[1], 2)));
  drop policy if exists staff_photos_del on storage.objects;
  create policy staff_photos_del on storage.objects for delete to authenticated using (bucket_id = 'staff-photos'
    and (((storage.foldername(name))[1] = auth.uid()::text and public.my_role() is not null) or public.can_person((storage.foldername(name))[1], 2)));
  drop policy if exists site_media_reviews_write on storage.objects;
  create policy site_media_reviews_write on storage.objects for insert to authenticated with check (bucket_id = 'site-media' and (storage.foldername(name))[1] = 'reviews' and public.my_perm('revs') >= 2);
end $$;

-- ========== ٩) مين ينده على إيه ==========
-- دوال داخلية: محدش بينده عليها من بره (كان أي زائر يقدر ينده على _voucher_post ويغيّر المخزون)
do $$ declare f regprocedure; begin
  for f in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname = any(array[
    '_pages','_perms_ok','_perms_full','_perms','_old_perms','_topics','_topic_of','_topic_on','_notify','_notify_sale_edit','_daily_sales','_person_json','_phone','_email',
    '_login_create','_person_rules','_locs_norm','_role_of','_keep_manager','_attend_now','_withdraw_post','_set_balance','_voucher_post','_wa_build','_wa_enqueue',
    '_bh_confirm_phone_user','trg_notify','trg_order_commission','trg_sale_commission','site_guard_order_item_price',
    'app_commission_pending','app_commission_reverse_sale','app_commission_settle','wa_collect','wa_dispatch','wa_unstick']) loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  -- دوال الكاشير: للي داخل بحساب بس، وكل دالة بتراجع الصلاحية جواها
  for f in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname = any(array[
    'my_role','my_loc','my_level','my_staff_name','my_name','my_perm','my_locs','my_all_locs','can_loc','can_person','need','need_loc',
    'app_me','app_me_save','app_people','app_people_names','app_person_create','app_person_save','app_person_card','app_jobs','app_job_save',
    'app_attend','app_attend_set','app_attend_del','app_adjust_add','app_adjust_del','app_expense_add','app_withdraw_add',
    'app_notifs','app_notif_seen','app_notif_prefs','app_notif_pref_set','app_notif_read',
    'app_add_expense','app_add_staff','app_update_staff','app_link_staff','app_admin_create_user','app_admin_update_user','app_admin_set_password',
    'app_customer_code','app_customer_save','app_customer_find','app_day_sales','app_day_sales2','app_discount_report','app_expense_report','app_month_report',
    'app_staff_report','app_staff_report2','app_withdrawal_report','app_import_products','app_import_stock','app_issue','app_receive','app_product_save','app_update_product',
    'app_return_add','app_return_cancel','app_sale_delete','app_sale_item_set','app_sale_item_set_disc','app_sale_update','app_sell','app_sell_disc','app_sell_pay','app_sell_pay_v2','app_sell_pay_v3',
    'app_set_balance','app_set_setting','app_setting_set','app_voucher_decide','app_voucher_post','app_voucher_post_at','app_voucher_request','app_voucher_reverse',
    'app_withdrawal_add','app_withdrawal_staff','pos_feedback_done','pos_order_cancel','pos_order_confirm','pos_order_deliver','pos_order_out','pos_review_delete','pos_review_save',
    'wa_config_set','wa_set_token','wa_token_present']) loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
