-- خصم المدير: نسبة على فروع أو موظفين لمدة محددة، بتنزل لوحدها على بيع الكاشير.
-- بيتشغّل بعد 2026-12-26-1-levels-qr.sql، وينفع يتشغّل أكتر من مرة. إضافات بس.

-- ========== صلاحية الصفحة disc ==========
create or replace function public._pages() returns text[]
language sql immutable set search_path to 'public' as $$
  select array['sell','ord','move_recv','move_issue','move_ret','stock','all','prod','review','sup','cust','revs','fb',
    'exp','wd','rep','log','people','jobs','zones','set','notif','disc']
$$;
update public.jobs set perms = perms || '{"disc":3}' where key = 'gm' and not perms ? 'disc';

-- ========== الجداول ==========
create table if not exists public.manager_discounts (
  id uuid primary key default gen_random_uuid(),
  percent numeric not null check (percent > 0 and percent <= 100),
  locs text[] not null check (cardinality(locs) > 0),   -- {*} = كل الفروع
  users uuid[] check (cardinality(users) > 0),          -- فاضي = كل الموظفين
  starts_at timestamptz not null, ends_at timestamptz not null, check (ends_at > starts_at),
  note text, request_id uuid unique,
  created_by uuid not null, created_name text, created_at timestamptz not null default now(),
  stopped_at timestamptz, stopped_by uuid, stopped_name text);
alter table public.manager_discounts enable row level security;
revoke all on public.manager_discounts from public, anon, authenticated;

alter table public.sales
  add column if not exists disc_source text check (disc_source in ('manual','manager','level','code')),
  add column if not exists disc_id uuid references public.manager_discounts(id),
  add column if not exists mgr_discount numeric not null default 0;
create index if not exists sales_disc on public.sales(disc_id) where disc_id is not null;

-- ========== إدارة الخصومات ==========
create or replace function public._disc_can(p_locs text[]) returns boolean
language sql stable security definer set search_path to 'public' as $$ select coalesce(my_all_locs() or p_locs <@ my_locs(), false) $$;

create or replace function public._disc_json(d manager_discounts) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('id',d.id,'percent',d.percent,'locs',d.locs,
    'loc_names',(select coalesce(jsonb_agg(name order by sort, id),'[]') from locations where id = any(d.locs)),
    'users',(select coalesce(jsonb_agg(jsonb_build_object('user_id',u,'name',_person_json(u)->>'name') order by n),'[]') from unnest(d.users) with ordinality x(u,n)),
    'starts_at',d.starts_at,'ends_at',d.ends_at,'note',d.note,
    'state',case when d.stopped_at is not null then 'stopped' when d.ends_at <= now() then 'ended' when d.starts_at > now() then 'scheduled' else 'active' end,
    'created_by',d.created_name,'created_at',d.created_at,'stopped_at',d.stopped_at,'stopped_by',d.stopped_name,
    'can_stop',d.stopped_at is null and d.ends_at > now() and my_perm('disc') >= 2 and _disc_can(d.locs))
    || (select jsonb_build_object('bills',count(*),'amount',coalesce(sum(mgr_discount),0)) from sales where disc_id = d.id and location_id = any(my_locs()))
$$;

create or replace function public.app_disc_list(p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  perform need('disc',1);
  return (select coalesce(jsonb_agg(j order by array_position(array['active','scheduled'], j->>'state') nulls last, created_at desc),'[]') from (
    select _disc_json(d) j, d.created_at from manager_discounts d
    where my_all_locs() or '*' = any(d.locs) or d.locs && my_locs()
    order by (d.stopped_at is null and d.ends_at > now()) desc, d.created_at desc limit least(greatest(coalesce(p_limit,100),1),500)) x);
end $$;

-- تاريخ بتوقيت القاهرة. p_end: التاريخ من غير ساعة = لآخر اليوم
create or replace function public._cairo_ts(p text, p_end boolean) returns timestamptz
language plpgsql stable set search_path to 'public' as $$
declare v text := trim(p);
begin
  if v !~ '^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?$' then raise exception 'x'; end if;
  return (v::timestamp + case when p_end and length(v) = 10 then interval '1 day' else interval '0' end) at time zone 'Africa/Cairo';
exception when others then raise exception 'التاريخ غير صحيح';
end $$;

create or replace function public.app_disc_create(p_percent numeric, p_locs text[] default null, p_users uuid[] default null,
  p_from text default null, p_to text default null, p_note text default null, p_request uuid default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare d manager_discounts; ls text[] := nullif(array(select distinct x from unnest(p_locs) x where trim(x) <> '' order by 1),'{}');
  us uuid[] := nullif(array(select distinct x from unnest(p_users) x where x is not null),'{}'); a timestamptz; b timestamptz;
begin
  perform need('disc',2);
  if p_request is not null then
    perform pg_advisory_xact_lock(hashtext(p_request::text));
    select * into d from manager_discounts where request_id = p_request;
    if found then
      if d.created_by is distinct from auth.uid() then raise exception 'غير مسموح'; end if;
      return _disc_json(d);
    end if;
  end if;
  if p_percent is null or not (p_percent > 0 and p_percent <= 100) or p_percent <> round(p_percent,2) then raise exception 'نسبة الخصم من ٠ لـ ١٠٠'; end if;
  if ls is null and us is null then raise exception 'اختار فرع أو موظف'; end if;
  if ls is null then ls := case when my_all_locs() then '{*}' else my_locs() end; end if;
  if '*' = any(ls) then ls := '{*}';
  elsif exists(select 1 from unnest(ls) x where not exists(select 1 from locations where id = x)) then raise exception 'الفرع مش موجود'; end if;
  if cardinality(ls) = 0 or not _disc_can(ls) then raise exception 'الفرع ده مش من فروعك'; end if;
  if exists(select 1 from unnest(us) x where x not in (select n.user_id from app_people_names() n)) then raise exception 'الموظف ده مش متاح'; end if;
  a := coalesce(_cairo_ts(nullif(trim(p_from),''), false), now());
  b := coalesce(_cairo_ts(nullif(trim(p_to),''), true), ((a at time zone 'Africa/Cairo')::date + 1)::timestamp at time zone 'Africa/Cairo');
  if b <= a then raise exception 'نهاية الخصم لازم تكون بعد بدايته'; end if;
  if b <= now() then raise exception 'المدة دي خلصت'; end if;
  insert into manager_discounts(percent, locs, users, starts_at, ends_at, note, request_id, created_by, created_name)
    values (p_percent, ls, us, a, b, left(nullif(trim(coalesce(p_note,'')),''),120), p_request, auth.uid(), my_name()) returning * into d;
  return _disc_json(d);
end $$;

create or replace function public.app_disc_stop(p_id uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare d manager_discounts;
begin
  perform need('disc',2);
  select * into d from manager_discounts where id = p_id for update;
  if not found then raise exception 'الخصم مش موجود'; end if;
  if not _disc_can(d.locs) then raise exception 'غير مسموح'; end if;
  if d.stopped_at is null and d.ends_at > now() then
    update manager_discounts set stopped_at = now(), stopped_by = auth.uid(), stopped_name = my_name() where id = p_id returning * into d;
  end if;
  return _disc_json(d);
end $$;

-- الخصم الساري للبايع في الفرع دلوقتي: الأكبر بس
create or replace function public._disc_for(p_loc text, p_user uuid) returns manager_discounts
language sql stable security definer set search_path to 'public' as $$
  select * from manager_discounts where stopped_at is null and starts_at <= now() and ends_at > now()
    and (p_loc = any(locs) or '*' = any(locs)) and (users is null or p_user = any(users))
  order by percent desc, created_at, id limit 1
$$;

create or replace function public.app_disc_now(p_location text) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare d manager_discounts;
begin
  perform need('sell',2); perform need_loc(p_location);
  d := _disc_for(p_location, auth.uid());
  if d.id is null then return jsonb_build_object('found',false,'now',now()); end if;
  return jsonb_build_object('found',true,'id',d.id,'percent',d.percent,'note',d.note,'ends_at',d.ends_at,'now',now());
end $$;

-- ========== البيع ==========
-- الأكبر بس من: اليدوي للمدير، خصم المدير، خصم المستوى أو الكود. ولو اتساووا بالترتيب ده.
-- الخصم = round(المجموع × النسبة ÷ 100, 2)، والعمولة من الإجمالي بعد الخصم.
-- لو الإجمالي مش زي اللي الكاشير شايفه (p_expected) البيع كله بيترفض بـ BH409. نسخة v4 القديمة زي ما هي من غير خصم المدير
create or replace function public.app_sell_pay_v5(p_location text, p_items jsonb, p_request uuid, p_expected numeric, p_discount_pct numeric default 0,
  p_pay_method text default 'cash', p_code text default null, p_customer uuid default null, p_cust_name text default null, p_cust_phone text default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare sid uuid; c customers; s sales; r jsonb; d manager_discounts; man numeric := coalesce(p_discount_pct,0); cust numeric := 0; pct numeric; src text;
  disc numeric; tot numeric; cm numeric := 0; cd text := upper(trim(coalesce(p_code,''))); ph text := nullif(site_phone_norm(p_cust_phone),''); nm text := left(trim(coalesce(p_cust_name,'')),80);
begin
  perform need('sell',2); perform need_loc(p_location);
  if p_request is null then raise exception 'رقم العملية ناقص'; end if;
  perform pg_advisory_xact_lock(hashtext(p_request::text));
  if not exists(select 1 from sales where request_id = p_request) then
    if coalesce(jsonb_array_length(p_items),0) = 0 then raise exception 'السلة فاضية'; end if;
    if p_expected is null then raise exception 'الإجمالي المعروض ناقص'; end if;
    if not (man >= 0 and man <= 100) then raise exception 'نسبة الخصم غير صحيحة'; end if;
    if man > 0 and my_role() is distinct from 'manager' then raise exception 'الخصم للمدير بس'; end if;
    if p_customer is not null then
      select * into c from customers where user_id = p_customer;
      if not found then raise exception 'العميل مش موجود'; end if;
    elsif ph is not null then
      if ph !~ '^01[0125][0-9]{8}$' then raise exception 'رقم موبايل العميل غير صحيح'; end if;
      select * into c from customers where phone in (ph, '2'||ph) limit 1;
      if not found then
        if length(nm) < 2 then raise exception 'اكتب اسم العميل'; end if;
        insert into customers(user_id, name, phone) values (gen_random_uuid(), nm, ph) on conflict (phone) do nothing;
        select * into c from customers where phone = ph;
      end if;
    end if;
    r := _code_rule(cd, c.user_id);
    if (r->>'found')::boolean then cust := (r->>'pct')::numeric * 100;
    elsif cd <> '' then raise exception 'الكود مش موجود'; end if;
    d := _disc_for(p_location, auth.uid());
    pct := greatest(man, coalesce(d.percent,0), cust);
    src := case when pct = 0 then null when pct = man then 'manual' when pct = d.percent then 'manager' when (r->>'own')::boolean then 'level' else 'code' end;
    sid := app_sell_pay(p_location, p_items, p_request, my_name(), 0, p_pay_method);
    select * into s from sales where id = sid;
    disc := round(s.subtotal * pct / 100, 2); tot := s.subtotal - disc;
    if abs(tot - p_expected) > 0.01 then  -- قرش واحد سماح لتقريب الشاشة
      raise exception 'الإجمالي اتغيّر: بقى % ج.م بدل % ج.م. راجع السلة وأكّد تاني', round(tot,2), round(p_expected,2) using errcode = 'BH409',
        detail = jsonb_build_object('expected',p_expected,'subtotal',s.subtotal,'discount',disc,'total',tot,'disc_source',src,'disc_percent',pct)::text;
    end if;
    if (r->>'found')::boolean then
      cm := round(tot * (r->>'commission_pct')::numeric, 2);
      if c.user_id is not null then perform _customer_code(c.user_id); end if;
    end if;
    update sales set total = tot, discount_amount = disc, discount_pct = pct, disc_source = src, disc_id = case when src = 'manager' then d.id end,
      mgr_discount = case when src = 'manager' then disc else 0 end, level_discount = case when src = 'level' then disc else 0 end,
      code_discount = case when src = 'code' then disc else 0 end, code = nullif(cd,''), commission = cm, customer_id = c.user_id,
      cashback_rate = case when c.user_id is not null then site_tier_rate(c.points_lifetime) end where id = sid;
    if cm > 0 then update customers set commission_balance = commission_balance + cm, updated_at = now() where user_id = (r->>'owner')::uuid; end if;
  end if;
  r := app_sell_pay_v3(p_location, p_items, p_request);
  select * into s from sales where id = (r->>'sale_id')::uuid;
  return r || jsonb_build_object('subtotal',s.subtotal,'discount',s.discount_amount,'total',s.total,'level_discount',s.level_discount,'code_discount',s.code_discount,
    'own_code',exists(select 1 from customers where user_id = s.customer_id and upper(code) = s.code),
    'mgr_discount',s.mgr_discount,'manual_discount',s.discount_amount - s.mgr_discount - s.level_discount - s.code_discount,
    'disc_source',s.disc_source,'disc_percent',s.discount_pct,'disc_id',s.disc_id,'disc_note',(select note from manager_discounts where id = s.disc_id));
end $$;

-- ========== التقفيلة والتقرير ==========
-- مجموع amount = مجموع discount_amount. الفواتير القديمة (قبل عمود code_discount) خصم الكود فيها = الزيادة عن نسبة المدير
create or replace function public._disc_by(p_locs text[], p_a timestamptz, p_b timestamptz)
returns table(location_id text, source text, disc_id uuid, percent numeric, note text, bills bigint, amount numeric)
language sql stable security definer set search_path to 'public' as $$
  select s.location_id, x.src, d.id, d.percent, d.note, count(*), sum(x.v)
  from sales s
  cross join lateral (select case when s.code is not null and s.disc_source is null and s.level_discount = 0 and s.code_discount = 0
    then greatest(s.discount_amount - round(coalesce(s.subtotal,0) * s.discount_pct / 100, 2), 0) else s.code_discount end cd) k
  cross join lateral (values ('manager',s.mgr_discount), ('level',s.level_discount), ('code',k.cd),
    ('manual',s.discount_amount - s.mgr_discount - s.level_discount - k.cd)) x(src, v)
  left join manager_discounts d on x.src = 'manager' and d.id = s.disc_id
  where s.location_id = any(p_locs) and s.created_at >= p_a and s.created_at < p_b and x.v <> 0
  group by 1,2,3,4,5
$$;

create or replace function public.app_disc_report(p_year int, p_month int) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare a timestamp := make_timestamp(p_year, p_month, 1, 0, 0, 0);
begin
  perform need('rep',1);
  return (select coalesce(jsonb_agg(to_jsonb(x) order by location_id, amount desc),'[]')
    from _disc_by(my_locs(), a at time zone 'Africa/Cairo', (a + interval '1 month') at time zone 'Africa/Cairo') x);
end $$;

do $$ declare s text; f record; begin
  s := pg_get_functiondef('public._day_close(text,date,boolean)'::regprocedure);
  if strpos(s, 'discount_by') = 0 then
    if strpos(s, '''discount'',t.disc,') = 0 then raise exception 'الدالة _day_close اتغيرت'; end if;
    execute replace(s, '''discount'',t.disc,', '''discount'',t.disc,
    ''discount_by'',(select coalesce(jsonb_agg(to_jsonb(y) - ''location_id'' order by y.amount desc),''[]'') from r, _disc_by(array[p_loc], r.a, r.b) y),');
  end if;
  for f in select oid::regprocedure p, proname n from pg_proc where pronamespace = 'public'::regnamespace and proname in ('_pages','_disc_can','_disc_json','_cairo_ts',
      '_disc_for','_disc_by','_day_close','app_disc_list','app_disc_create','app_disc_stop','app_disc_now','app_sell_pay_v5','app_disc_report') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.p);
    if f.n ~ '^app_' then execute format('grant execute on function %s to authenticated', f.p); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
