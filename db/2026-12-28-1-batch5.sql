-- دفعة 5: خصم بالقيمة وهدايا الفاتورة (app_sell_pay_v6)، أوبن داي، تقفيلتي، والبيانات الشخصية.
-- بيتشغّل بعد 2026-12-27-customer-codes.sql، وينفع يتشغّل أكتر من مرة. إضافات بس: v5 وكل القديم شغال زي ما هو،
-- وapp_open_day_new والأوبن داي القديم (od-YYYYMMDD) ما بيتلمسوش.
set local lock_timeout = '5s';

-- ========== الجداول ==========
create table if not exists public.sale_gifts (
  sale_id uuid not null references public.sales(id) on delete cascade, product_id uuid not null references public.products(id),
  qty int not null check (qty between 1 and 5), name text not null, user_id uuid, created_at timestamptz not null default now(),
  primary key (sale_id, product_id));
create table if not exists public.open_days (
  id uuid primary key default gen_random_uuid(), location_id text not null unique references public.locations(id), name text not null,
  from_date date not null, to_date date not null, check (to_date >= from_date), source text not null references public.locations(id), check (source <> location_id),
  created_by uuid, created_at timestamptz not null default now(), closed_at timestamptz, closed_by uuid);
-- المقفول ما يظهرش في قوايم اختيار الفرع
alter table public.locations add column if not exists closed boolean not null default false;
create table if not exists public.open_day_users (
  open_day_id uuid not null references public.open_days(id) on delete cascade, user_id uuid not null references public.profiles(user_id) on delete cascade,
  primary key (open_day_id, user_id));
create index if not exists open_day_users_user on public.open_day_users(user_id);
-- كل عملية برقمها: الإعادة بنفس p_request ما بتحركش المخزون تاني
create table if not exists public.open_day_moves (
  request_id uuid primary key, open_day_id uuid not null references public.open_days(id) on delete cascade,
  kind text not null check (kind in ('create','add','close')), voucher_id uuid, user_id uuid, created_at timestamptz not null default now());
-- منفصل عن profiles عشان اللي بيشوف صفحة الموظفين ما يشوفش البيانات دي
create table if not exists public.profile_private (
  user_id uuid primary key references public.profiles(user_id) on delete cascade, birth_date date, address text, updated_at timestamptz not null default now());

do $$ declare t text; c record; begin
  foreach t in array array['sale_gifts','open_days','open_day_users','open_day_moves','profile_private'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
  -- نوعين جداد: حركة gift ومصدر خصم manual_amount
  for c in select conrelid::regclass tb, conname n, pg_get_constraintdef(oid) d from pg_constraint where contype = 'c'
      and ((conrelid = 'public.movements'::regclass and pg_get_constraintdef(oid) like '%issue_out%' and pg_get_constraintdef(oid) not like '%''gift''%')
        or (conrelid = 'public.sales'::regclass and pg_get_constraintdef(oid) like '%disc_source%' and pg_get_constraintdef(oid) not like '%manual_amount%')) loop
    execute format('alter table %s drop constraint %I, add constraint %I %s', c.tb, c.n, c.n,
      replace(replace(c.d, '''issue_out''::text', '''issue_out''::text, ''gift''::text'), '''manual''::text', '''manual''::text, ''manual_amount''::text'));
  end loop;
end $$;
-- زي sale_items: اللي يقدر يشوف الفاتورة يشوف هداياها
grant select on public.sale_gifts to authenticated;
drop policy if exists p_sgifts on public.sale_gifts;
create policy p_sgifts on public.sale_gifts for select to authenticated using (exists (select 1 from public.sales s where s.id = sale_id));

-- ========== المكان: الأوبن داي الشغال النهارده من أماكن موظفيه ==========
-- my_locs هي اللي كل الـRLS و can_loc و need_loc بيرجعوا لها، فده المكان الوحيد
create or replace function public._cairo_today() returns date
language sql stable set search_path to 'public' as $$ select (now() at time zone 'Africa/Cairo')::date $$;

create or replace function public._od_locs(p_user uuid) returns text[]
language sql stable security definer set search_path to 'public' as $$
  select coalesce(array_agg(o.location_id), '{}') from open_days o join open_day_users u on u.open_day_id = o.id
  where u.user_id = p_user and o.closed_at is null and _cairo_today() between o.from_date and o.to_date
$$;

-- ========== الأصناف: تحقق ودمج المكرر ==========
create or replace function public._items(p jsonb) returns table(product_id uuid, qty int)
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if jsonb_typeof(p) is distinct from 'array' then raise exception 'قايمة الأصناف غير صحيحة'; end if;
  if exists(select 1 from jsonb_array_elements(p) x where jsonb_typeof(x) <> 'object' or coalesce(x->>'product_id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') then
    raise exception 'المنتج مش موجود'; end if;
  if exists(select 1 from jsonb_array_elements(p) x where coalesce(x->>'qty','') !~ '^0*[1-9][0-9]{0,5}$') then raise exception 'كمية غير صحيحة'; end if;
  if exists(select 1 from jsonb_array_elements(p) x where not exists(select 1 from products where id = (x->>'product_id')::uuid)) then raise exception 'المنتج مش موجود'; end if;
  return query select (x->>'product_id')::uuid, sum((x->>'qty')::int)::int from jsonb_array_elements(p) x group by 1 order by 1;
end $$;

-- ========== البيع ==========
create or replace function public._sale_gifts_json(p_sale uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object('product_id',product_id,'name',name,'qty',qty) order by name, product_id),'[]') from sale_gifts where sale_id = p_sale
$$;

-- رد الفاتورة: نفس رد v5 + gifts
create or replace function public._sale_reply(p_sale uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare s sales; c customers; reg boolean; tok text; r jsonb := '{}';
begin
  select * into s from sales where id = p_sale;
  select * into c from customers where user_id = s.customer_id;
  if found then
    reg := exists(select 1 from auth.users where id = c.user_id);
    if not reg then
      select token into tok from customer_links where customer_id = c.user_id and used_at is null and expires_at > now() + interval '7 days' order by created_at desc limit 1;
      if tok is null then
        tok := replace(gen_random_uuid()::text,'-','');
        insert into customer_links(token, customer_id) values (tok, c.user_id);
      end if;
    end if;
    r := jsonb_build_object('name',c.name,'phone',c.phone,'registered',reg,'token',tok,'earned_points',s.points_earned,'earned_cashback',s.cashback_earned,
      'points',c.points_lifetime,'cashback',c.cashback_balance);
  end if;
  return r || jsonb_build_object('sale_id',s.id,'subtotal',s.subtotal,'discount',s.discount_amount,'total',s.total,'level_discount',s.level_discount,'code_discount',s.code_discount,
    'own_code',coalesce(upper(c.code) = s.code, false),'mgr_discount',s.mgr_discount,'manual_discount',s.discount_amount - s.mgr_discount - s.level_discount - s.code_discount,
    'disc_source',s.disc_source,'disc_percent',s.discount_pct,'disc_id',s.disc_id,'disc_note',(select note from manager_discounts where id = s.disc_id),
    'gifts',_sale_gifts_json(s.id));
end $$;

-- v5 + خصم يدوي بالقيمة + هدايا. الأكبر بالجنيه بس من: اليدوي، خصم المدير، المستوى أو الكود. ولو اتساووا بالترتيب ده
create or replace function public.app_sell_pay_v6(p_location text, p_items jsonb, p_request uuid, p_expected numeric, p_discount_pct numeric default 0,
  p_pay_method text default 'cash', p_code text default null, p_customer uuid default null, p_cust_name text default null, p_cust_phone text default null,
  p_discount_amt numeric default 0, p_gifts jsonb default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare sid uuid; c customers; s sales; r jsonb; d manager_discounts; o open_days; g record; man numeric := coalesce(p_discount_pct,0); amt numeric := coalesce(p_discount_amt,0);
  cust numeric := 0; pct numeric; src text; disc numeric; tot numeric; cm numeric := 0; cd text := upper(trim(coalesce(p_code,'')));
  ph text := nullif(site_phone_norm(p_cust_phone),''); nm text := left(trim(coalesce(p_cust_name,'')),80); gf jsonb := '[]';
begin
  perform need('sell',2);
  if p_request is null then raise exception 'رقم العملية ناقص'; end if;
  perform pg_advisory_xact_lock(hashtext(p_request::text));
  select * into s from sales where request_id = p_request;
  if found then  -- إعادة: صاحب الفاتورة ياخد رده حتى لو مدة الأوبن داي خلصت
    if s.user_id is distinct from auth.uid() then perform need_loc(s.location_id); end if;
    return _sale_reply(s.id);
  end if;
  -- قفل الأوبن داي قبل الفحص: القفل والبيع ما يعدّوش مع بعض
  select * into o from open_days where location_id = p_location for share;
  if o.closed_at is not null then raise exception 'الأوبن داي ده اتقفل'; end if;
  if o.id is not null and my_role() <> 'manager' and _cairo_today() not between o.from_date and o.to_date then raise exception 'الأوبن داي ده مش في مدته. بيع من فرعك'; end if;
  perform need_loc(p_location);
  if p_items is null or p_items = '[]' then raise exception 'السلة فاضية'; end if;
  perform _items(p_items);
  if p_expected is null then raise exception 'الإجمالي المعروض ناقص'; end if;
  if not (man >= 0 and man <= 100) then raise exception 'نسبة الخصم غير صحيحة'; end if;
  if not (amt >= 0 and amt < 1e9) or amt <> round(amt,2) then raise exception 'قيمة الخصم غير صحيحة'; end if;
  if man > 0 and amt > 0 then raise exception 'اختار خصم واحد: نسبة أو قيمة'; end if;
  if (man > 0 or amt > 0) and my_role() is distinct from 'manager' then raise exception 'الخصم للمدير بس'; end if;
  if p_gifts is not null and p_gifts not in ('null','[]') then
    select jsonb_agg(jsonb_build_object('product_id',i.product_id,'qty',i.qty)) into gf from _items(p_gifts) i;
    if (select sum(x.qty) from _items(gf) x) > 5 then raise exception 'أقصى عدد هدايا في الفاتورة 5 قطع'; end if;
    if exists(select 1 from _items(gf) x join bundles b on b.product_id = x.product_id) then raise exception 'العرض مينفعش يكون هدية. اختار منتج'; end if;
    if exists(select 1 from _items(gf) x join products p on p.id = x.product_id where not p.active) then raise exception 'الهدية دي منتج موقوف'; end if;
  end if;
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
  -- كل صفوف المخزون بتتقفل بترتيب ثابت، فبيعتين مع بعض ما يعلّقوش بعض
  perform 1 from stock k where k.location_id = p_location and k.product_id in (select x.product_id from _items(p_items) x union select x.product_id from _items(gf) x
    union select b.product_id from _items(p_items) x join bundle_items b on b.bundle_id = x.product_id) order by k.product_id for update;
  sid := app_sell_pay(p_location, p_items, p_request, my_name(), 0, p_pay_method);
  select * into s from sales where id = sid;
  if amt > s.subtotal then raise exception 'الخصم أكبر من إجمالي الفاتورة (% ج.م)', round(s.subtotal,2); end if;
  d := _disc_for(p_location, auth.uid());
  select x.src, x.pct, x.v into src, pct, disc from (values (1,'manual_amount',0,amt), (2,'manual',man,round(s.subtotal*man/100,2)),
      (3,'manager',d.percent,round(s.subtotal*d.percent/100,2)), (4,case when (r->>'own')::boolean then 'level' else 'code' end,cust,round(s.subtotal*cust/100,2))) x(n,src,pct,v)
    where x.pct > 0 or x.v > 0 order by x.v desc, x.n limit 1;
  pct := coalesce(pct,0); disc := coalesce(disc,0); tot := s.subtotal - disc;
  if abs(tot - p_expected) > 0.01 then  -- قرش واحد سماح لتقريب الشاشة
    raise exception 'الإجمالي اتغيّر: بقى % ج.م بدل % ج.م. راجع السلة وأكّد تاني', round(tot,2), round(p_expected,2) using errcode = 'BH409',
      detail = jsonb_build_object('expected',p_expected,'subtotal',s.subtotal,'discount',disc,'total',tot,'disc_source',src,'disc_percent',pct)::text;
  end if;
  if (r->>'found')::boolean then
    cm := round(tot * (r->>'commission_pct')::numeric, 2);
    if c.user_id is not null then perform _customer_code(c.user_id); end if;
  end if;
  for g in select x.product_id, x.qty, p.name||coalesce(' '||p.size_label,'') nm from _items(gf) x join products p on p.id = x.product_id order by 1 loop
    perform _move(p_location, g.product_id, -g.qty, 'gift', sid, 'هدية', false, my_name());
    insert into sale_gifts(sale_id, product_id, qty, name, user_id) values (sid, g.product_id, g.qty, g.nm, auth.uid());
  end loop;
  update sales set total = tot, discount_amount = disc, discount_pct = pct, disc_source = src, disc_id = case when src = 'manager' then d.id end,
    mgr_discount = case when src = 'manager' then disc else 0 end, level_discount = case when src = 'level' then disc else 0 end,
    code_discount = case when src = 'code' then disc else 0 end, code = nullif(cd,''), commission = cm, customer_id = c.user_id,
    cashback_rate = case when c.user_id is not null then site_tier_rate(c.points_lifetime) end where id = sid;
  if cm > 0 then update customers set commission_balance = commission_balance + cm, updated_at = now() where user_id = (r->>'owner')::uuid; end if;
  return _sale_reply(sid);
end $$;

-- ========== تعديل الدوال الموجودة ==========
-- كل تعديل: الدالة، علامة إنه اتعمل قبل كده، القديم، الجديد
do $$ declare e text[]; s text; begin
  foreach e slice 1 in array array[
    ['my_locs()','_od_locs','p.location_id)) x','p.location_id) || _od_locs(p.user_id)) x'],
    -- تاريخ الميلاد والعنوان: صاحبهم والمدير بس
    ['_person_json(uuid)','profile_private',$q$'active',p.active)$q$,$q$'active',p.active)
    || case when p_user = auth.uid() or my_role() = 'manager' then (select jsonb_build_object('birth_date',max(v.birth_date),'address',max(v.address)) from profile_private v where v.user_id = p_user) else '{}' end$q$],
    ['app_me()','contact_phone',$q$jsonb_build_object('locs', to_jsonb(my_locs()))$q$,
      $q$jsonb_build_object('locs', to_jsonb(my_locs())) || (select jsonb_build_object('full_name',full_name,'contact_phone',contact_phone) from profiles where user_id = auth.uid())$q$],
    -- حركة الهدية زي حركة البيع في الحذف وتعديل الوقت، ولوحدها في التقفيلة
    ['app_sale_delete(uuid)','gift',$q$ref=p_sale and kind='sale'$q$,$q$ref=p_sale and kind in ('sale','gift')$q$],
    ['app_sale_update(uuid,text,text)','gift',$q$ref=p_sale and kind='sale'$q$,$q$ref=p_sale and kind in ('sale','gift')$q$],
    ['_day_close(text,date,boolean)','gifted',$q$(where kind = 'withdrawal'),0) withdrawn,$q$,$q$(where kind = 'withdrawal'),0) withdrawn, -coalesce(sum(qty) filter (where kind = 'gift'),0) gifted,$q$],
    ['_sale_item_edit(uuid,text,uuid,uuid,integer,numeric)','sale_gifts',$q$    delete from sale_items where sale_id=p_sale and product_id=p_product;
  elsif$q$,$q$    delete from sale_items where sale_id=p_sale and product_id=p_product;
    if exists(select 1 from sale_gifts where sale_id=p_sale) and not exists(select 1 from sale_items where sale_id=p_sale) then
      raise exception 'الفاتورة فيها هدية: امسح الفاتورة كلها بدل آخر صنف'; end if;
  elsif$q$],
    -- الخصم بالقيمة ثابت بالجنيه، ومش أكبر من الفاتورة بعد التعديل
    ['app_sale_item_set_disc(uuid,uuid,uuid,integer,numeric)','manual_amount',$q$dn := round(sub*coalesce(s.discount_pct,0)/100.0,2);$q$,
      $q$dn := case when s.disc_source = 'manual_amount' then least(s.discount_amount, sub) else round(sub*coalesce(s.discount_pct,0)/100.0,2) end;$q$],
    ['app_return_quote(uuid)','gifts','return _return_base(p_sale);',$q$return _return_base(p_sale) || jsonb_build_object('gifts', _sale_gifts_json(p_sale));$q$]
  ] loop
    s := pg_get_functiondef(('public.'||e[1])::regprocedure);
    if strpos(s, e[2]) = 0 then
      if strpos(s, e[3]) = 0 then raise exception 'الدالة % اتغيرت', e[1]; end if;
      execute replace(s, e[3], e[4]);
    end if;
  end loop;
end $$;
do $$ declare f record; begin
  for f in select oid::regprocedure p, proname n from pg_proc where pronamespace = 'public'::regnamespace and proname in ('_cairo_today','_od_locs','_items','_sale_gifts_json','_sale_reply','app_sell_pay_v6') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.p);
    if f.n ~ '^app_' then execute format('grant execute on function %s to authenticated', f.p); end if;
  end loop;
end $$;

-- >>>>>>>>>> الجزء 2: لو الملف هيتطبق على دفعتين، القطع هنا. كل جزء بيقفل صلاحياته بنفسه <<<<<<<<<<
-- ========== أوبن داي ==========
create or replace function public._od_can(p_source text) returns boolean
language sql stable security definer set search_path to 'public' as $$ select coalesce((my_role() = 'manager' or my_perm('set') >= 2) and can_loc(p_source), false) $$;

create or replace function public._od_stats(p_loc text) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  -- المبعوت = كل الوارد ناقص الأذونات المعكوسة
  with m as (select x.product_id, sum(x.qty) sent from movements x left join voucher_requests v on v.id = x.ref and x.kind = 'adjust'
      where x.location_id = p_loc and (x.kind in ('issue_in','receive') or v.to_location = p_loc) group by 1),
  k as (select product_id, coalesce(m.sent,0) sent, coalesce(s.qty,0) "left" from m full join (select * from stock where location_id = p_loc) s using (product_id))
  select jsonb_build_object('items',(select coalesce(jsonb_agg(jsonb_build_object('product_id',p.id,'name',p.name,'size_label',p.size_label,'sent',k.sent,'left',k."left") order by p.code),'[]')
      from k join products p on p.id = k.product_id where k.sent <> 0 or k."left" <> 0),
    'sales_count',(select count(*) from sales where location_id = p_loc),
    'sales_total',(select coalesce(sum(total),0) from sales where location_id = p_loc) - (select coalesce(sum(total),0) from returns where location_id = p_loc and status = 'posted'))
$$;

create or replace function public._od_json(o open_days) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('id',o.id,'location_id',o.location_id,'name',o.name,'from',o.from_date,'to',o.to_date,'source',o.source,
    'source_name',(select name from locations where id = o.source),
    'users',(select coalesce(jsonb_agg(jsonb_build_object('user_id',u.user_id,'name',_person_json(u.user_id)->>'name') order by _person_json(u.user_id)->>'name'),'[]') from open_day_users u where u.open_day_id = o.id),
    -- بضاعة رجعت بعد القفل (حذف فاتورة أو مرتجع): بيبقى ended تاني عشان تتقفل وترجع للفرع
    'state',case when o.closed_at is not null and not exists(select 1 from stock where location_id = o.location_id and qty > 0) then 'closed'
      when o.closed_at is not null or o.to_date < _cairo_today() then 'ended' when o.from_date > _cairo_today() then 'scheduled' else 'active' end,
    'closed_at',o.closed_at,'can_edit',_od_can(o.source)) || _od_stats(o.location_id)
$$;

create or replace function public._od_get(p_id uuid) returns open_days
language plpgsql security definer set search_path to 'public' as $$
declare o open_days;
begin
  select * into o from open_days where id = p_id for update;
  if not found then
    if my_role() is not null and exists(select 1 from locations where id like 'od-%' and md5(id)::uuid = p_id) then raise exception 'الأوبن داي القديم ده للعرض بس'; end if;
    raise exception 'الأوبن داي مش موجود';
  end if;
  if not _od_can(o.source) then raise exception 'غير مسموح'; end if;
  return o;
end $$;

-- رقم العملية: null = أول مرة، غير كده الأوبن داي بتاع العملية القديمة
create or replace function public._od_request(p_request uuid, p_kind text, p_id uuid) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare m open_day_moves;
begin
  if my_role() is null then raise exception 'غير مسموح'; end if;
  if p_request is null then raise exception 'رقم العملية ناقص'; end if;
  perform pg_advisory_xact_lock(hashtext(p_request::text));
  select * into m from open_day_moves where request_id = p_request;
  if not found then return null; end if;
  if m.user_id is distinct from auth.uid() or m.kind <> p_kind or (p_id is not null and m.open_day_id <> p_id) then raise exception 'غير مسموح: رقم العملية مستخدم قبل كده'; end if;
  return m.open_day_id;
end $$;

-- نقل بنفس إذن الصرف الموجود. الناقص بيرفض العملية كلها باسم المنتج
create or replace function public._od_send(p_frm text, p_tto text, p_items jsonb, p_note text) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare its jsonb; nm text;
begin
  select jsonb_agg(jsonb_build_object('product_id',i.product_id,'qty',i.qty)) into its from _items(p_items) i;
  if its is null then raise exception 'اختار المنتجات'; end if;
  select p.name into nm from _items(its) i join bundles b on b.product_id = i.product_id join products p on p.id = i.product_id limit 1;
  if found then raise exception 'العرض بيتسحب بمنتجاته، مش كعرض: %', nm; end if;
  perform 1 from stock where location_id in (p_frm, p_tto) and product_id in (select i.product_id from _items(its) i) order by location_id, product_id for update;
  return _voucher_post('issue', p_frm, p_tto, its, p_note, null, null, my_name());
end $$;

create or replace function public._od_users_set(p_id uuid, p_users uuid[]) returns void
language plpgsql security definer set search_path to 'public' as $$
declare us uuid[] := array(select distinct x from unnest(p_users) x where x is not null);
begin
  if cardinality(us) = 0 then raise exception 'اختار موظف واحد على الأقل'; end if;
  if exists(select 1 from unnest(us) x where x not in (select n.user_id from app_people_names() n) and x not in (select user_id from open_day_users where open_day_id = p_id)) then
    raise exception 'الموظف ده مش متاح'; end if;
  delete from open_day_users where open_day_id = p_id and user_id <> all(us);
  insert into open_day_users select p_id, x from unnest(us) x on conflict do nothing;
end $$;

create or replace function public._od_name(p text) returns text
language plpgsql immutable set search_path to 'public' as $$
declare n text := regexp_replace(trim(coalesce(p,'')), '\s+', ' ', 'g');
begin
  if length(n) not between 2 and 60 then raise exception 'اكتب اسم الأوبن داي (من حرفين لـ 60)'; end if;
  return n;
end $$;

create or replace function public.app_od_create(p_name text, p_from date, p_to date, p_source text, p_items jsonb, p_users uuid[], p_request uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare o open_days; pid uuid; nm text; f date := coalesce(p_from, _cairo_today()); t date := coalesce(p_to, p_from, _cairo_today());
begin
  if not (my_role() is not null and (my_role() = 'manager' or my_perm('set') >= 2)) then raise exception 'غير مسموح'; end if;
  pid := _od_request(p_request, 'create', null);
  if pid is not null then select * into o from open_days where id = pid; return _od_json(o); end if;
  nm := _od_name(p_name);
  if p_source is null or not exists(select 1 from locations where id = p_source) or p_source like 'od-%' then raise exception 'اختار الفرع اللي هتسحب منه'; end if;
  if not _od_can(p_source) then raise exception 'غير مسموح'; end if;
  if t < f then raise exception 'نهاية المدة لازم تكون بعد بدايتها'; end if;
  if t < _cairo_today() then raise exception 'المدة دي خلصت'; end if;
  if t - f > 60 then raise exception 'أقصى مدة للأوبن داي 60 يوم'; end if;
  pid := gen_random_uuid();
  -- لاحقة عشوائية: ما تتلخبطش مع od-YYYYMMDD بتاعة app_open_day_new
  insert into locations(id, name, is_main, sort) values ('od-'||to_char(f,'YYYYMMDD')||'-'||left(pid::text,8), nm, false, 90);
  insert into open_days(id, location_id, name, from_date, to_date, source, created_by)
    values (pid, 'od-'||to_char(f,'YYYYMMDD')||'-'||left(pid::text,8), nm, f, t, p_source, auth.uid()) returning * into o;
  perform _od_users_set(o.id, p_users);
  insert into open_day_moves values (p_request, o.id, 'create', _od_send(p_source, o.location_id, p_items, 'أوبن داي: '||nm), auth.uid());
  return _od_json(o);
end $$;

create or replace function public.app_od_add(p_id uuid, p_items jsonb, p_request uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare o open_days; dup uuid := _od_request(p_request, 'add', p_id);
begin
  o := _od_get(p_id);
  if dup is not null then return _od_json(o); end if;
  if o.closed_at is not null then raise exception 'الأوبن داي ده اتقفل'; end if;
  if o.to_date < _cairo_today() then raise exception 'مدة الأوبن داي خلصت. مدّ المدة الأول'; end if;
  insert into open_day_moves values (p_request, o.id, 'add', _od_send(o.source, o.location_id, p_items, 'أوبن داي: '||o.name), auth.uid());
  return _od_json(o);
end $$;

-- الفاضي (null) بيفضل زي ما هو
create or replace function public.app_od_update(p_id uuid, p_name text default null, p_from date default null, p_to date default null, p_users uuid[] default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare o open_days := _od_get(p_id); f date := coalesce(p_from, o.from_date); t date := coalesce(p_to, o.to_date);
begin
  if o.closed_at is not null then raise exception 'الأوبن داي ده اتقفل'; end if;
  if t < f then raise exception 'نهاية المدة لازم تكون بعد بدايتها'; end if;
  if t <> o.to_date and t < _cairo_today() then raise exception 'المدة دي خلصت'; end if;
  if t - f > 60 then raise exception 'أقصى مدة للأوبن داي 60 يوم'; end if;
  update open_days set name = case when p_name is null then name else _od_name(p_name) end, from_date = f, to_date = t where id = o.id returning * into o;
  update locations set name = o.name where id = o.location_id and name <> o.name;
  if p_users is not null then perform _od_users_set(o.id, p_users); end if;
  return _od_json(o);
end $$;

-- بيقفل ويرجّع الباقي. لو بضاعة رجعت له بعد القفل، نفس الدالة بترجّعها للفرع
create or replace function public.app_od_close(p_id uuid, p_request uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare o open_days; its jsonb; dup uuid := _od_request(p_request, 'close', p_id);
begin
  o := _od_get(p_id);
  if dup is not null then return _od_json(o); end if;
  update open_days set closed_at = coalesce(closed_at, now()), closed_by = coalesce(closed_by, auth.uid()) where id = o.id returning * into o;
  update locations set closed = true where id = o.location_id;
  perform 1 from stock where location_id = o.location_id order by product_id for update;
  select jsonb_agg(jsonb_build_object('product_id',product_id,'qty',qty)) into its from stock where location_id = o.location_id and qty > 0;
  insert into open_day_moves values (p_request, o.id, 'close', case when its is not null then _od_send(o.location_id, o.source, its, 'قفل أوبن داي: '||o.name) end, auth.uid());
  return _od_json(o);
end $$;

create or replace function public.app_od_list() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare td text := to_char(_cairo_today(),'YYYYMMDD');
begin
  if my_role() is distinct from 'manager' then perform need('set',1); end if;
  return (select coalesce(jsonb_agg(j order by d desc, k desc),'[]') from (
    select _od_json(o) j, to_char(o.from_date,'YYYYMMDD') d, o.created_at::text k from open_days o where can_loc(o.source)
    union all  -- القديم: للعرض بس
    select jsonb_build_object('id',md5(l.id)::uuid,'location_id',l.id,'name',l.name,'from',null,'to',null,'source',null,'source_name',null,'users','[]'::jsonb,'closed_at',null,
      'state',case when substr(l.id,4) = td then 'active' when substr(l.id,4) > td then 'scheduled' else 'ended' end,'can_edit',false,'legacy',true) || _od_stats(l.id), substr(l.id,4), ''
    from locations l where l.id like 'od-%' and can_loc(l.id) and not exists(select 1 from open_days where location_id = l.id)) x);
end $$;

create or replace function public.app_od_mine() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare o open_days; h text;
begin
  if my_role() is null then raise exception 'غير مسموح'; end if;
  select * into o from open_days where my_perm('sell') >= 2 and location_id = any(_od_locs(auth.uid())) order by created_at desc, id limit 1;
  if not found then return jsonb_build_object('found',false); end if;
  select coalesce(location_id, nullif(locs[1],'*')) into h from profiles where user_id = auth.uid();
  return jsonb_build_object('found',true,'id',o.id,'location_id',o.location_id,'name',o.name,'to',o.to_date,'home',h,'home_name',(select name from locations where id = h));
end $$;

-- ========== التقفيلة ==========
-- نفس أرقام app_day_close: الكاش والتحويل بعد المرتجع، وcash_due = expected_cash. المرتجع على اللي سجله (هو اللي دفع الفلوس من الدرج)
create or replace function public.app_my_close(p_from date, p_to date default null, p_user uuid default null, p_location text default null) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare boss boolean := coalesce(my_role() = 'manager', false); f date := coalesce(p_from, _cairo_today()); t date := coalesce(p_to, p_from, _cairo_today()); who uuid; a timestamptz; b timestamptz;
begin
  if my_role() is null or (not boss and p_user is distinct from null and p_user <> auth.uid()) then raise exception 'غير مسموح'; end if;
  who := case when boss then p_user else auth.uid() end;
  if t < f then raise exception 'نهاية المدة لازم تكون بعد بدايتها'; end if;
  if t - f > 91 then raise exception 'أقصى مدة 92 يوم'; end if;
  a := f::timestamp at time zone 'Africa/Cairo'; b := (t+1)::timestamp at time zone 'Africa/Cairo';
  return (with s as (select x.*, coalesce(x.pay_method,'cash') pm from sales x where x.created_at >= a and x.created_at < b
      and (who is null or x.user_id = who) and (p_location is null or x.location_id = p_location)),
    rt as (select x.total, coalesce(x.pay_method, z.pay_method, 'cash') pm from returns x left join sales z on z.id = x.sale_id
      where x.status = 'posted' and x.created_at >= a and x.created_at < b and (who is null or coalesce(x.user_id, z.user_id) = who)
        and (p_location is null or coalesce(x.location_id, z.location_id) = p_location)),
    t1 as (select count(*) n, coalesce(sum(total) filter (where pm = 'cash'),0) cash, coalesce(sum(total) filter (where pm <> 'cash'),0) oth, coalesce(sum(discount_amount),0) disc from s),
    r1 as (select count(*) n, coalesce(sum(total),0) total, coalesce(sum(total) filter (where pm = 'cash'),0) cash from rt),
    e1 as (select coalesce(sum(amount),0) v from expenses where expense_date between f and t and (who is null or user_id = who) and (p_location is null or location_id = p_location)),
    si as (select s.id, s.customer_id, i.product_id, i.qty, i.price from s join sale_items i on i.sale_id = s.id)
    select jsonb_build_object('from',f,'to',t,'total',t1.cash + t1.oth - r1.total,'cash',t1.cash - r1.cash,'other',t1.oth - (r1.total - r1.cash),'count',t1.n,'discount',t1.disc,
      'returns',jsonb_build_object('count',r1.n,'total',r1.total,'cash',r1.cash),'expenses',e1.v,'cash_due',t1.cash - r1.cash - e1.v,
      'bills',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'created_at',s.created_at,'total',s.total,'pay_method',s.pm,'location_name',l.name,'employee',s.employee,'cust_name',c.name,
          'items_count',(select coalesce(sum(qty),0) from sale_items where sale_id = s.id),'gifts_count',(select coalesce(sum(qty),0) from sale_gifts where sale_id = s.id)) order by s.created_at desc, s.id),'[]')
        from s join locations l on l.id = s.location_id left join customers c on c.user_id = s.customer_id),
      'customers',(select coalesce(jsonb_agg(jsonb_build_object('customer_id',c.user_id,'name',c.name,'phone',c.phone,'bills',x.n,'total',x.v) order by x.v desc, c.name),'[]')
        from (select customer_id, count(*) n, sum(total) v from s where customer_id is not null group by 1) x join customers c on c.user_id = x.customer_id),
      'products',(select coalesce(jsonb_agg(jsonb_build_object('product_id',p.id,'name',p.name,'size_label',p.size_label,'image',p.image,'qty',x.q,'total',x.v) order by x.q desc, p.code),'[]')
        from (select product_id, sum(qty) q, sum(qty*price) v from si group by 1) x join products p on p.id = x.product_id),
      'gifts',(select coalesce(jsonb_agg(jsonb_build_object('product_id',x.product_id,'name',x.nm,'qty',x.q) order by x.q desc, x.nm),'[]')
        from (select g.product_id, max(g.name) nm, sum(g.qty) q from s join sale_gifts g on g.sale_id = s.id group by 1) x))
    from t1, r1, e1);
end $$;

-- ========== البيانات الشخصية ==========
create or replace function public.app_me_update(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare me uuid := auth.uid(); k text; n text; ad text; bd date;
begin
  if my_role() is null then raise exception 'غير مسموح'; end if;
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'البيانات غير صحيحة'; end if;
  for k in select jsonb_object_keys(p) loop
    if k not in ('full_name','birth_date','contact_phone','email','address','photo') then raise exception 'غير مسموح بتعديل: %', left(k,40); end if;
    if jsonb_typeof(p->k) not in ('string','null') then raise exception 'البيانات غير صحيحة'; end if;
  end loop;
  if p ? 'full_name' then
    n := regexp_replace(trim(coalesce(p->>'full_name','')), '\s+', ' ', 'g');
    if length(n) not between 2 and 80 or n ~ '[[:cntrl:]\u200b-\u200f\u202a-\u202e\u2066-\u2069]' then raise exception 'اكتب الاسم صح (من حرفين لـ 80)'; end if;
    -- التقارير بتجمع بالاسم، فاسمين زي بعض يلخبطوا مبيعات الناس
    if exists(select 1 from profiles x where x.user_id <> me and x.active and lower(_person_json(x.user_id)->>'name') = lower(n)) then raise exception 'الاسم ده متسجل لحد تاني في الفريق'; end if;
  end if;
  if coalesce(p->>'birth_date','') <> '' then
    begin
      if p->>'birth_date' !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'x'; end if;
      bd := (p->>'birth_date')::date;
    exception when others then raise exception 'تاريخ الميلاد غير صحيح'; end;
    if bd < date '1920-01-01' or bd > _cairo_today() - interval '10 years' then raise exception 'تاريخ الميلاد غير صحيح'; end if;
  end if;
  ad := nullif(trim(coalesce(p->>'address','')),'');
  if length(ad) > 300 then raise exception 'العنوان طويل (أقصاه 300 حرف)'; end if;
  if coalesce(p->>'photo','') <> '' and p->>'photo' !~ ('^'||me||'/[A-Za-z0-9_-]+\.(webp|jpg|jpeg)$') then raise exception 'مسار الصورة غير صحيح'; end if;
  update profiles set full_name = case when p ? 'full_name' then n else full_name end,
    contact_phone = case when not p ? 'contact_phone' then contact_phone when trim(coalesce(p->>'contact_phone','')) = '' then null else _phone(p->>'contact_phone') end,
    email = case when p ? 'email' then _email(p->>'email') else email end,
    photo = case when p ? 'photo' then nullif(p->>'photo','') else photo end where user_id = me;
  if p ? 'birth_date' or p ? 'address' then
    insert into profile_private(user_id, birth_date, address) values (me, bd, ad) on conflict (user_id) do update
      set birth_date = case when p ? 'birth_date' then bd else profile_private.birth_date end, address = case when p ? 'address' then ad else profile_private.address end, updated_at = now();
  end if;
  return app_me();
end $$;

do $$ declare f record; begin
  for f in select oid::regprocedure p, proname n from pg_proc where pronamespace = 'public'::regnamespace and proname in ('_od_can','_od_stats','_od_json','_od_get','_od_request','_od_send','_od_users_set','_od_name',
      'app_od_create','app_od_add','app_od_update','app_od_close','app_od_list','app_od_mine','app_my_close','app_me_update') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.p);
    if f.n ~ '^app_' then execute format('grant execute on function %s to authenticated', f.p); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
