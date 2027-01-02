begin;
set local lock_timeout='5s';

CREATE OR REPLACE FUNCTION public._pages()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
AS $function$select array['sell','ord','move_recv','move_issue','move_ret','stock','all','prod','review','sup','cust','revs','fb','dispatch_plan','online_rep','costs','branch_fin','collect','valuation','prints','work','exp','wd','rep','log','people','jobs','zones','set','notif','disc','sale_add','sale_edit','sale_void','online_add','online_manage','online_cancel','online_track','dispatch_add','dispatch_edit','dispatch_cancel','dispatch_correct','dispatch_config','task_execute','task_track','export_data','sale_backdate']$function$
;

create table access_audit(id uuid primary key default gen_random_uuid(),actor uuid,at timestamptz not null default now(),subject_type text not null,subject_key text not null,before_data jsonb,after_data jsonb,reason text not null);
alter table access_audit enable row level security;
revoke all on access_audit from public,anon,authenticated;
create function _access_need(p_action text) returns void language plpgsql stable security definer set search_path=public as $$begin
 if my_role() is null or my_perm(p_action)<1 then raise exception 'غير مسموح بهذه العملية';end if;
end$$;
create function _access_seed(p jsonb) returns jsonb language plpgsql immutable set search_path=public as $$declare result jsonb:=coalesce(p,'{}');a text;rule jsonb;rules jsonb:='{"sale_add":["sell",2],"sale_edit":["rep",2],"sale_void":["rep",3],"online_add":["ord",2],"online_manage":["ord",2],"online_cancel":["ord",2],"online_track":["ord",2],"dispatch_add":["dispatch_plan",2],"dispatch_edit":["dispatch_plan",2],"dispatch_cancel":["dispatch_plan",2],"dispatch_correct":["dispatch_plan",3],"dispatch_config":["dispatch_plan",3],"task_execute":[null,0],"task_track":[null,0],"export_data":[null,0],"sale_backdate":["rep",2]}'::jsonb;begin
 for a,rule in select * from jsonb_each(rules) loop result:=result||jsonb_build_object(a,case when rule->>0 is not null and coalesce((p->>(rule->>0))::int,0)>=(rule->>1)::int then 1 else 0 end);end loop;
 return result||jsonb_build_object('task_execute',1,'task_track',0,'sale_backdate',0,'export_data',case when greatest(coalesce((p->>'rep')::int,0),coalesce((p->>'costs')::int,0),coalesce((p->>'branch_fin')::int,0))>=1 then 1 else 0 end);
end$$;
create function _access_normalize(p jsonb) returns jsonb language plpgsql immutable set search_path=public as $$declare result jsonb:=p;a text;rule jsonb;rules jsonb:='{"sale_add":["sell",2],"sale_edit":["rep",2],"sale_void":["rep",3],"online_add":["ord",2],"online_manage":["ord",2],"online_cancel":["ord",2],"online_track":["ord",2],"dispatch_add":["dispatch_plan",2],"dispatch_edit":["dispatch_plan",2],"dispatch_cancel":["dispatch_plan",2],"dispatch_correct":["dispatch_plan",3],"dispatch_config":["dispatch_plan",3],"task_execute":[null,0],"task_track":[null,0],"export_data":[null,0],"sale_backdate":["rep",2]}'::jsonb;begin
 if p is null then return null;end if;
 for a,rule in select * from jsonb_each(rules) loop if rule->>0 is not null and coalesce((p->>(rule->>0))::int,0)<(rule->>1)::int then result:=result||jsonb_build_object(a,0);end if;end loop;return result;
end$$;
-- Preserve existing operational access except the explicitly tightened seller and warehouse roles.
do $$declare j jobs;p profiles;pm jsonb;begin
 for j in select * from jobs loop
  pm:=j.perms;
  if j.key in('sales_rep','warehouse') then pm:=pm||'{"ord":0,"dispatch_plan":0,"move_issue":0}'::jsonb;end if;
  pm:=_access_seed(pm);
  if j.key in('sales_rep','warehouse') then pm:=pm||'{"export_data":0}'::jsonb;end if;
  update jobs set perms=pm where key=j.key;
  insert into access_audit(actor,subject_type,subject_key,before_data,after_data,reason) values(auth.uid(),'job',j.key,j.perms,pm,'تفعيل الصلاحيات التشغيلية المنفصلة');
 end loop;
 for p in select * from profiles where perms is not null loop
  pm:=p.perms;
  if p.job in('sales_rep','warehouse') and p.role<>'manager' then pm:=pm||'{"ord":0,"dispatch_plan":0,"move_issue":0}'::jsonb;end if;
  pm:=_access_seed(pm);
  if p.job in('sales_rep','warehouse') and p.role<>'manager' then pm:=pm||'{"export_data":0}'::jsonb;end if;
  update profiles set perms=pm where user_id=p.user_id;
  insert into access_audit(actor,subject_type,subject_key,before_data,after_data,reason) values(auth.uid(),'person',p.user_id::text,p.perms,pm,'تفعيل الصلاحيات التشغيلية المنفصلة');
 end loop;
end$$;
insert into jobs(key,name,all_locs,perms,sort) values('online_agent','مسؤول الأونلاين',false,_access_seed('{"ord":2,"cust":1,"stock":1,"online_rep":1}')||'{"online_cancel":0,"export_data":0}',90) on conflict(key) do nothing;
alter table fulfillment_tasks add column revision bigint not null default 1;

CREATE OR REPLACE FUNCTION public.app_sell_pay(p_location text, p_items jsonb, p_request uuid DEFAULT NULL::uuid, p_employee text DEFAULT NULL::text, p_discount_pct numeric DEFAULT 0, p_pay_method text DEFAULT 'cash'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare sid uuid := gen_random_uuid(); it jsonb; pr numeric; tot numeric := 0; q int; pid uuid; emp text;
  disc numeric := 0; pct numeric := coalesce(p_discount_pct,0); pm text := coalesce(nullif(trim(p_pay_method),''),'cash');
  comp record;
begin
 perform _access_need('sale_add');
  perform need('sell',2);
  perform need_loc(p_location);
  if pm not in ('cash','instapay','vodafone') then raise exception 'طريقة الدفع غير صحيحة'; end if;
  if pct < 0 or pct > 100 then raise exception 'نسبة الخصم غير صحيحة'; end if;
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
    select price into pr from products where id = pid and active;
    if not found or pr is null or pr not between 0 and 1000000000 then raise exception 'صنف غير متاح أو بدون سعر بيع مسجل';end if;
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
end $function$
;
CREATE OR REPLACE FUNCTION public.app_sell(p_location text, p_items jsonb, p_request uuid DEFAULT NULL::uuid, p_employee text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare sid uuid := gen_random_uuid(); it jsonb; pr numeric; tot numeric := 0; q int; pid uuid; emp text;
begin
 perform _access_need('sale_add');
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
end $function$
;
CREATE OR REPLACE FUNCTION public.app_sell_disc(p_location text, p_items jsonb, p_request uuid DEFAULT NULL::uuid, p_employee text DEFAULT NULL::text, p_discount_pct numeric DEFAULT 0)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare sid uuid := gen_random_uuid(); it jsonb; pr numeric; tot numeric := 0; q int; pid uuid; emp text; disc numeric := 0; pct numeric := coalesce(p_discount_pct,0);
begin
 perform _access_need('sale_add');
  perform need('sell',2);
  perform need_loc(p_location);
  if pct < 0 or pct > 100 then raise exception 'نسبة الخصم غير صحيحة'; end if;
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
end $function$
;
CREATE OR REPLACE FUNCTION public.app_sell_pay_v2(p_location text, p_items jsonb, p_request uuid DEFAULT NULL::uuid, p_employee text DEFAULT NULL::text, p_discount_pct numeric DEFAULT 0, p_pay_method text DEFAULT 'cash'::text, p_code text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare sid uuid; tot numeric; cd jsonb; bd numeric; cm numeric;
begin
 perform _access_need('sale_add');
  sid := app_sell_pay(p_location, p_items, p_request, p_employee, p_discount_pct, p_pay_method);
  if p_code is not null and length(trim(p_code)) > 0 then
    cd := app_code_info(p_code);
    if coalesce((cd->>'found')::boolean,false) then
      select total into tot from sales where id = sid;
      bd := round(coalesce(tot,0) * coalesce((cd->>'buyer_pct')::numeric,0), 2);
      cm := round((coalesce(tot,0) - bd) * coalesce((cd->>'commission_pct')::numeric,0), 2);
      update sales set total = coalesce(tot,0) - bd,
        discount_amount = coalesce(discount_amount,0) + bd,
        code = upper(trim(p_code)), commission = cm
      where id = sid;
      update customers set commission_balance = coalesce(commission_balance,0) + cm, updated_at = now()
      where user_id = (cd->>'owner')::uuid;
    end if;
  end if;
  return sid;
end $function$
;
CREATE OR REPLACE FUNCTION public.app_sell_pay_v3(p_location text, p_items jsonb, p_request uuid, p_employee text DEFAULT NULL::text, p_discount_pct numeric DEFAULT 0, p_pay_method text DEFAULT 'cash'::text, p_code text DEFAULT NULL::text, p_cust_name text DEFAULT NULL::text, p_cust_phone text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare sid uuid; c customers; s sales; ph text := nullif(site_phone_norm(p_cust_phone),'');
  nm text := left(nullif(trim(coalesce(p_cust_name,'')),''),80); reg boolean; tok text;
begin
 perform _access_need('sale_add');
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
end $function$
;
CREATE OR REPLACE FUNCTION public.app_sell_pay_v4(p_location text, p_items jsonb, p_request uuid, p_discount_pct numeric DEFAULT 0, p_pay_method text DEFAULT 'cash'::text, p_code text DEFAULT NULL::text, p_customer uuid DEFAULT NULL::uuid, p_cust_name text DEFAULT NULL::text, p_cust_phone text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare sid uuid; c customers; s sales; r jsonb; bd numeric; cm numeric; own boolean; res jsonb; cd text := upper(trim(coalesce(p_code,'')));
  ph text := nullif(site_phone_norm(p_cust_phone),''); nm text := left(trim(coalesce(p_cust_name,'')),80);
begin
 perform _access_need('sale_add');
  perform need('sell',2); perform need_loc(p_location);
  if p_request is null then raise exception 'رقم العملية ناقص'; end if;
  perform pg_advisory_xact_lock(hashtext(p_request::text));
  if not exists(select 1 from sales where request_id = p_request) then
    if coalesce(jsonb_array_length(p_items),0) = 0 then raise exception 'السلة فاضية'; end if;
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
    if cd <> '' and not (r->>'found')::boolean then raise exception 'الكود مش موجود'; end if;
    sid := app_sell_pay(p_location, p_items, p_request, my_name(), p_discount_pct, p_pay_method);
    if (r->>'found')::boolean then
      own := (r->>'own')::boolean;
      select * into s from sales where id = sid;
      bd := round(s.total * (r->>'pct')::numeric, 2);
      cm := round((s.total - bd) * (r->>'commission_pct')::numeric, 2);
      if c.user_id is not null then perform _customer_code(c.user_id); end if;
      -- discount_pct = الخصم كله، عشان تعديل صنف في الفاتورة بعدين مايضيعش خصم العميل
      update sales set total = s.total - bd, discount_amount = s.discount_amount + bd,
        discount_pct = round(100 - (100 - s.discount_pct) * (1 - (r->>'pct')::numeric), 2),
        level_discount = case when own then bd else 0 end, code_discount = case when own then 0 else bd end,
        code = nullif(cd,''), commission = cm, customer_id = c.user_id, cashback_rate = case when c.user_id is not null then site_tier_rate(c.points_lifetime) end
        where id = sid;
      if cm > 0 then update customers set commission_balance = commission_balance + cm, updated_at = now() where user_id = (r->>'owner')::uuid; end if;
    end if;
  end if;
  res := app_sell_pay_v3(p_location, p_items, p_request);
  select * into s from sales where id = (res->>'sale_id')::uuid;
  return res || jsonb_build_object('level_discount',s.level_discount,'code_discount',s.code_discount,
    'own_code',exists(select 1 from customers where user_id = s.customer_id and upper(code) = s.code),
    'subtotal',s.subtotal,'discount',s.discount_amount,'total',s.total);
end $function$
;
CREATE OR REPLACE FUNCTION public.app_sell_pay_v5(p_location text, p_items jsonb, p_request uuid, p_expected numeric, p_discount_pct numeric DEFAULT 0, p_pay_method text DEFAULT 'cash'::text, p_code text DEFAULT NULL::text, p_customer uuid DEFAULT NULL::uuid, p_cust_name text DEFAULT NULL::text, p_cust_phone text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare sid uuid; c customers; s sales; r jsonb; d manager_discounts; man numeric := coalesce(p_discount_pct,0); cust numeric := 0; pct numeric; src text;
  disc numeric; tot numeric; cm numeric := 0; cd text := upper(trim(coalesce(p_code,''))); ph text := nullif(site_phone_norm(p_cust_phone),''); nm text := left(trim(coalesce(p_cust_name,'')),80);
begin
 perform _access_need('sale_add');
  perform need('sell',2); perform need_loc(p_location);
  if p_request is null then raise exception 'رقم العملية ناقص'; end if;
  perform pg_advisory_xact_lock(hashtext(p_request::text));
  if not exists(select 1 from sales where request_id = p_request) then
    if coalesce(jsonb_array_length(p_items),0) = 0 then raise exception 'السلة فاضية'; end if;
    if p_expected is null then raise exception 'الإجمالي المعروض ناقص'; end if;
    if not (man >= 0 and man <= 100) then raise exception 'نسبة الخصم غير صحيحة'; end if;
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
end $function$
;
CREATE OR REPLACE FUNCTION public.app_sell_pay_v6(p_location text, p_items jsonb, p_request uuid, p_expected numeric, p_discount_pct numeric DEFAULT 0, p_pay_method text DEFAULT 'cash'::text, p_code text DEFAULT NULL::text, p_customer uuid DEFAULT NULL::uuid, p_cust_name text DEFAULT NULL::text, p_cust_phone text DEFAULT NULL::text, p_discount_amt numeric DEFAULT 0, p_gifts jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare sid uuid; c customers; s sales; r jsonb; d manager_discounts; o open_days; g record; man numeric := coalesce(p_discount_pct,0); amt numeric := coalesce(p_discount_amt,0);
  offer jsonb; offer_cut numeric:=0; cust numeric := 0; pct numeric; src text; disc numeric; tot numeric; cm numeric := 0; cd text := upper(trim(coalesce(p_code,'')));
  ph text := nullif(site_phone_norm(p_cust_phone),''); nm text := left(trim(coalesce(p_cust_name,'')),80); gf jsonb := '[]';
begin
 perform _access_need('sale_add');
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
  offer:=_branch_offer_pick(p_location,p_items,'branch',nullif(current_setting('app.campaign',true),'')::uuid);
  -- كل صفوف المخزون بتتقفل بترتيب ثابت، فبيعتين مع بعض ما يعلّقوش بعض
  perform 1 from stock k where k.location_id = p_location and k.product_id in (select x.product_id from _items(p_items) x union select x.product_id from _items(gf) x
    union select b.product_id from _items(p_items) x join bundle_items b on b.bundle_id = x.product_id union select nullif(offer->>'gift_product_id','')::uuid) order by k.product_id for update;
  sid := app_sell_pay(p_location, p_items, p_request, my_name(), 0, p_pay_method);
  select * into s from sales where id = sid;
  if amt > s.subtotal then raise exception 'الخصم أكبر من إجمالي الفاتورة (% ج.م)', round(s.subtotal,2); end if;
  d := _disc_for(p_location, auth.uid());
  offer_cut:=coalesce((offer->>'discount')::numeric,0);
  select x.src, x.pct, x.v into src, pct, disc from (values (1,'manual_amount',0,amt), (2,'manual',man,round(s.subtotal*man/100,2)),
      (3,'manager',d.percent,round(s.subtotal*d.percent/100,2)), (4,case when (r->>'own')::boolean then 'level' else 'code' end,cust,round(s.subtotal*cust/100,2)),(5,'campaign_amount',0,offer_cut)) x(n,src,pct,v)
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
  if offer->>'discount_kind'='gift' then
    select coalesce(jsonb_agg(jsonb_build_object('product_id',i.product_id,'qty',i.qty)),'[]') into gf from _items(gf||jsonb_build_array(jsonb_build_object('product_id',offer->>'gift_product_id','qty',(offer->>'gift_qty')::int))) i;
    if (select sum(qty) from _items(gf))>5 then raise exception 'إجمالي الهدايا مع العرض أكثر من 5 قطع';end if;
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
  if offer is not null and (src='campaign_amount' or offer->>'discount_kind'='gift') then insert into sale_campaigns(sale_id,campaign_id,discount,gift_qty,snapshot) values(sid,(offer->>'id')::uuid,case when src='campaign_amount' then disc else 0 end,case when offer->>'discount_kind'='gift' then (offer->>'gift_qty')::int else 0 end,offer);end if;
  return _sale_reply(sid);
end $function$
;
CREATE OR REPLACE FUNCTION public.app_sell_pay_v7(p_location text, p_items jsonb, p_request uuid, p_expected numeric, p_discount_pct numeric DEFAULT 0, p_pay_method text DEFAULT 'cash'::text, p_code text DEFAULT NULL::text, p_customer uuid DEFAULT NULL::uuid, p_cust_name text DEFAULT NULL::text, p_cust_phone text DEFAULT NULL::text, p_discount_amt numeric DEFAULT 0, p_gifts jsonb DEFAULT NULL::jsonb, p_channel text DEFAULT 'branch'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r jsonb; existing sales;
begin
 perform _access_need('sale_add');
  if p_channel in('whatsapp','facebook','website') then raise exception 'سجل طلب الأونلاين من نافذة الطلبات؛ الخصم والمبيعات عند تأكيد الصرف مع الشحن';end if;
  perform need('sell',2); perform need_loc(p_location);
  if p_channel is null or p_channel not in ('branch','whatsapp','facebook') then raise exception 'مصدر البيع غير صحيح'; end if;
  if p_request is null then raise exception 'رقم العملية ناقص'; end if;
  perform pg_advisory_xact_lock(hashtext(p_request::text));
  select * into existing from sales where request_id=p_request;
  if found then
    if existing.voided_at is not null then raise exception 'الفاتورة السابقة ملغاة؛ ابدأ عملية جديدة'; end if;
    if existing.user_id is distinct from auth.uid() then raise exception 'رقم العملية مستخدم'; end if;
    return _sale_reply(existing.id);
  end if;
  r := app_sell_pay_v6(p_location,p_items,p_request,p_expected,p_discount_pct,p_pay_method,p_code,p_customer,p_cust_name,p_cust_phone,p_discount_amt,p_gifts);
  update sales set channel=p_channel where id=(r->>'sale_id')::uuid;
  return _sale_reply((r->>'sale_id')::uuid);
end $function$
;
CREATE OR REPLACE FUNCTION public.app_sell_pay_v8(p_location text, p_items jsonb, p_request uuid, p_expected numeric, p_discount_pct numeric DEFAULT 0, p_pay_method text DEFAULT 'cash'::text, p_code text DEFAULT NULL::text, p_customer uuid DEFAULT NULL::uuid, p_cust_name text DEFAULT NULL::text, p_cust_phone text DEFAULT NULL::text, p_discount_amt numeric DEFAULT 0, p_gifts jsonb DEFAULT NULL::jsonb, p_channel text DEFAULT 'branch'::text, p_campaign uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$declare r jsonb;begin
 perform _access_need('sale_add');
 perform need('sell',2);perform need_loc(p_location);perform set_config('app.campaign',coalesce(p_campaign::text,''),true);
 r:=app_sell_pay_v7(p_location,p_items,p_request,p_expected,p_discount_pct,p_pay_method,p_code,p_customer,p_cust_name,p_cust_phone,p_discount_amt,p_gifts,p_channel);
 perform set_config('app.campaign','',true);return r;
end$function$
;
CREATE OR REPLACE FUNCTION public.app_sale_update(p_sale uuid, p_local text, p_employee text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare ts timestamptz; loc text;
begin
 perform _access_need('sale_edit');
 if _ops_online(p_sale) then perform _access_need('online_manage');end if;
  perform need('rep',2);
  select location_id into loc from sales where id=p_sale for update;
  if loc is null then raise exception 'الفاتورة مش موجودة'; end if;
  perform need_loc(loc);
  if exists(select 1 from sales where id=p_sale and voided_at is not null) then raise exception 'الفاتورة ملغاة'; end if;
  if exists(select 1 from returns where sale_id=p_sale and status='posted') then raise exception 'الفاتورة عليها مرتجع؛ استخدم الإلغاء بدل تعديل الأصناف'; end if;
  if p_local is not null and trim(p_local)<>'' then
    ts := (trim(p_local)::timestamp) at time zone 'Africa/Cairo';
    if ts is distinct from (select created_at from sales where id=p_sale) then perform _access_need('sale_backdate');end if;
    update sales set created_at=ts where id=p_sale;
    update movements set created_at=ts where ref=p_sale and kind in ('sale','gift');
  end if;
  if p_employee is not null then
    update sales set employee=nullif(trim(p_employee),'') where id=p_sale;
    update movements set employee=nullif(trim(p_employee),'') where ref=p_sale and kind in ('sale','gift');
  end if;
  perform _notify_sale_edit(p_sale, loc);
end $function$
;
CREATE OR REPLACE FUNCTION public.app_sale_item_set(p_sale uuid, p_product uuid, p_new_product uuid, p_qty integer, p_price numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare loc text;
begin
 perform _access_need('sale_edit');
 if _ops_online(p_sale) then perform _access_need('online_manage');end if;
  perform need('rep',2);
  select location_id into loc from sales where id=p_sale for update;
  if loc is null then raise exception 'الفاتورة مش موجودة'; end if;
  perform need_loc(loc);
  if exists(select 1 from sales where id=p_sale and voided_at is not null) then raise exception 'الفاتورة ملغاة'; end if;
  if exists(select 1 from returns where sale_id=p_sale and status='posted') then raise exception 'الفاتورة عليها مرتجع؛ استخدم الإلغاء بدل تعديل الأصناف'; end if;
  perform _sale_item_edit(p_sale, loc, p_product, p_new_product, p_qty, p_price);
  update sales set total=(select coalesce(sum(qty*price),0) from sale_items where sale_id=p_sale) where id=p_sale;
  perform _notify_sale_edit(p_sale, loc);
end $function$
;
CREATE OR REPLACE FUNCTION public.app_sale_item_set_disc(p_sale uuid, p_product uuid, p_new_product uuid, p_qty integer, p_price numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s sales; sub numeric; dn numeric; k numeric;
begin
 perform _access_need('sale_edit');
 if _ops_online(p_sale) then perform _access_need('online_manage');end if;
  perform need('rep',2);
  select * into s from sales where id=p_sale for update;
  if not found then raise exception 'الفاتورة مش موجودة'; end if;
  perform need_loc(s.location_id);
  if exists(select 1 from sales where id=p_sale and voided_at is not null) then raise exception 'الفاتورة ملغاة'; end if;
  if exists(select 1 from returns where sale_id=p_sale and status='posted') then raise exception 'الفاتورة عليها مرتجع؛ استخدم الإلغاء بدل تعديل الأصناف'; end if;
  perform _sale_item_edit(p_sale, s.location_id, p_product, p_new_product, p_qty, p_price);
  select coalesce(sum(qty*price),0) into sub from sale_items where sale_id=p_sale;
  dn := case when s.disc_source = 'manual_amount' then least(s.discount_amount, sub) else round(sub*coalesce(s.discount_pct,0)/100.0,2) end;
  -- أجزاء الخصم بتتعدل بنفس نسبتها، عشان مصدر الخصم في التقفيلة يفضل مجموعه مظبوط
  k := case when s.discount_amount > 0 then dn / s.discount_amount else 0 end;
  update sales set subtotal=sub, discount_amount=dn, total=sub-dn,
    mgr_discount = case when disc_source = 'manager' then dn else 0 end,
    level_discount = case when disc_source = 'level' then dn when disc_source is null then least(round(level_discount*k,2),dn) else 0 end,
    code_discount = case when disc_source = 'code' then dn when disc_source is null then least(round(code_discount*k,2),dn) else 0 end
    where id=p_sale;
  perform _notify_sale_edit(p_sale, s.location_id);
end $function$
;
CREATE OR REPLACE FUNCTION public.app_sale_void(p_sale uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s sales; x record; nt text := left(trim(coalesce(p_reason,'')),500); own uuid;
begin
 perform _access_need('sale_void');
 if _ops_online(p_sale) then perform _access_need('online_cancel');end if;
  perform need('rep',3);
  perform 1 from orders where sale_id=p_sale order by id for update;
  select * into s from sales where id=p_sale for update;
  if not found then raise exception 'الفاتورة مش موجودة'; end if;
  perform need_loc(s.location_id);
  if s.voided_at is not null then return jsonb_build_object('id',s.id,'already_voided',true); end if;
  if length(nt)<3 then raise exception 'اكتب سبب الإلغاء'; end if;
  -- Lock all child returns while the sale lock prevents new ones.
  perform 1 from returns where sale_id=p_sale order by id for update;
  for x in
    with refs as (select p_sale id union select id from returns where sale_id=p_sale),
    moved as (select m.location_id l,m.product_id p,-sum(m.qty)::int q from movements m join refs r on r.id=m.ref group by 1,2),
    -- Legacy invoices may have no movement history: use their recorded bundle parts.
    legacy as (select s.location_id l,sp.product_id p,sum(i.qty*sp.qty)::int q from sale_items i
      cross join lateral _sale_parts(p_sale,i.product_id) sp where i.sale_id=p_sale group by 1,2),
    legacy_ret as (select r.location_id l,sp.product_id p,sum(i.qty*sp.qty)::int q from returns r join return_items i on i.return_id=r.id
      cross join lateral _sale_parts(p_sale,i.product_id) sp where r.sale_id=p_sale and r.status='posted' group by 1,2),
    legacy_gift as (select s.location_id l,product_id p,qty q from sale_gifts where sale_id=p_sale),
    fallback as (select l,p,sum(q)::int q from (select * from legacy union all select l,p,-q from legacy_ret union all select * from legacy_gift) a group by 1,2)
    select l,p,q from moved where q<>0 and exists(select 1 from movements where ref=p_sale) union all
    select l,p,q from fallback where q<>0 and not exists(select 1 from movements where ref=p_sale)
    order by p,l
  loop
    perform _move(x.l,x.p,x.q,'adjust',p_sale,'إلغاء فاتورة: '||nt,false,my_name());
  end loop;
  update sales set voided_at=now(),voided_by=auth.uid(),void_reason=nt where id=p_sale;
  update returns set status='canceled',canceled_by_sale=true where sale_id=p_sale and status='posted';
  perform _sale_points_sync(p_sale);
  perform app_commission_reverse_sale(p_sale);
  perform _wf_reverse_order_rewards(id) from orders where sale_id=p_sale;
  update fulfillment_tasks set state='cancelled',cancelled_at=now(),cancelled_by=auth.uid() where order_id in(select id from orders where sale_id=p_sale);
  insert into fulfillment_events(task_id,action,actor,payload) select id,'invoice_voided',auth.uid(),jsonb_build_object('sale_id',p_sale,'reason',nt) from fulfillment_tasks where order_id in(select id from orders where sale_id=p_sale);
  update orders set status='cancelled',cancelled_at=now(),cancelled_by=auth.uid(),note=coalesce(note,'')||' · إلغاء فاتورة الكاشير: '||nt where sale_id=p_sale and status<>'cancelled';
  perform _notify('sale_edit','إلغاء فاتورة',my_name()||' ألغى فاتورة '||upper(right(p_sale::text,6))||' · '||nt,p_sale,s.location_id,my_name());
  return jsonb_build_object('id',p_sale,'voided',true);
end $function$
;
CREATE OR REPLACE FUNCTION public.app_sale_delete(p_sale uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
 perform _access_need('sale_void');
 if _ops_online(p_sale) then perform _access_need('online_cancel');end if; perform app_sale_void(p_sale,'إلغاء من شاشة الفاتورة'); end $function$
;
CREATE OR REPLACE FUNCTION public.app_online_order_create(p jsonb, p_items jsonb, p_gifts jsonb, p_assignee uuid, p_request uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o orders;cfg fulfillment_config;x record;v products;t uuid;ph text:=site_phone_norm(p->>'phone');alt text:=nullif(site_phone_norm(p->>'phone_alt'),'');
 cust uuid;ship numeric:=(p->>'shipping')::numeric;cd text:=nullif(upper(trim(coalesce(p->>'code',''))),'');rule jsonb;offer jsonb;cm numeric;disc numeric:=coalesce((p->>'discount')::numeric,0);sub numeric:=0;ch text:=p->>'channel';loc text;
begin
 perform _access_need('online_add');
 perform need('ord',2);select * into cfg from fulfillment_config where singleton;loc:=coalesce(nullif(p->>'location',''),cfg.warehouse);perform need_loc(loc);
 if p_request is null then raise exception 'رقم العملية ناقص';end if;
 perform pg_advisory_xact_lock(hashtext(p_request::text));select * into o from orders where request_id=p_request;
 if found then if o.recorded_by is distinct from auth.uid() then raise exception 'رقم العملية مستخدم';end if;return o.id;end if;
 if ch is null or ch not in ('whatsapp','facebook') then raise exception 'اختر واتساب أو ماسنجر';end if;
 if length(trim(coalesce(p->>'name','')))<2 or length(trim(coalesce(p->>'address','')))<8 or trim(coalesce(p->>'governorate',''))='' then raise exception 'أكمل اسم العميل والمحافظة والعنوان بالتفصيل';end if;
 if length(p->>'governorate')>80 then raise exception 'اسم المحافظة طويل';end if;
 if ph is null or ph!~'^01[0125][0-9]{8}$' or (alt is not null and alt!~'^01[0125][0-9]{8}$') then raise exception 'رقم التليفون غير صحيح';end if;
 if ship is null or ship<0 or ship>100000 or ship<>round(ship,2) or disc<0 or disc<>round(disc,2) then raise exception 'راجع الشحن والخصم';end if;
 if not exists(select 1 from profiles where user_id=p_assignee and active) then raise exception 'اختر الموظف المسؤول عن التجهيز';end if;
 if coalesce(p->>'pay_method','cash') not in ('cash','instapay','vodafone') then raise exception 'طريقة الدفع غير صحيحة';end if;
 if not exists(select 1 from _items(p_items)) then raise exception 'الطلب بدون أصناف';end if;
 select user_id into cust from customers where phone in(ph,'2'||ph) limit 1;
 if cust is null then
  insert into customers(user_id,name,phone,address,governorate) values(gen_random_uuid(),left(trim(p->>'name'),100),ph,left(trim(p->>'address'),500),p->>'governorate') on conflict(phone) do nothing;
  select user_id into cust from customers where phone=ph;
 end if;
 perform _customer_code(cust);
 if cd is not null then rule:=_code_rule(cd,cust);if not coalesce((rule->>'found')::boolean,false) then raise exception 'كود الخصم غير صالح؛ راجعه قبل الحفظ';end if;end if;
 insert into orders(customer_id,name,phone,phone_alt,governorate,address,note,status,channel,request_id,recorded_by,source_location,pay_method,confirmed_at,confirmed_by)
 values(cust,left(trim(p->>'name'),100),ph,alt,p->>'governorate',left(trim(p->>'address'),500),left(p->>'note',1000),'confirmed',ch,p_request,auth.uid(),loc,coalesce(p->>'pay_method','cash'),now(),auth.uid()) returning * into o;
 for x in select * from _items(p_items) order by product_id loop
  select * into v from products where id=x.product_id and active;
  if not found or v.price is null or v.price<0 then raise exception 'صنف غير متاح أو بدون سعر';end if;
  insert into order_items values(o.id,v.id,v.code,v.name,v.size_label,x.qty,v.price,x.qty*v.price);sub:=sub+x.qty*v.price;
 end loop;
 if cd is not null and disc<round(sub*(rule->>'pct')::numeric,2) then raise exception 'الخصم أقل من خصم الكود؛ راجع الإجمالي';end if;
 offer:=_branch_offer_pick(loc,p_items,ch,nullif(p->>'campaign_id','')::uuid);
 if disc<coalesce((offer->>'discount')::numeric,0) then raise exception 'العرض اتغير؛ راجع إجمالي الطلب';end if;
 if offer->>'discount_kind'='gift' then p_gifts:=coalesce(p_gifts,'[]')||jsonb_build_array(jsonb_build_object('product_id',offer->>'gift_product_id','qty',(offer->>'gift_qty')::int));end if;
 perform _sale_stock_assert(loc,p_items,p_gifts);
 if disc>sub then raise exception 'الخصم أكبر من قيمة المنتجات';end if;
 for x in select * from _items(coalesce(p_gifts,'[]')) order by product_id loop
  select * into v from products where id=x.product_id and active;
  if not found or exists(select 1 from bundles where product_id=v.id) then raise exception 'هدية غير متاحة';end if;
  insert into order_gifts values(o.id,v.id,x.qty,v.name||coalesce(' '||v.size_label,''));
 end loop;
 if p ? 'expected_total' and (p->>'expected_total')::numeric is distinct from round(sub+ship-disc,2) then raise exception 'الأسعار اتغيرت؛ حدّث الكتالوج وراجع الإجمالي قبل الحفظ';end if;
 update orders set subtotal=sub,shipping=ship,discount=disc,total=round(sub+ship-disc,2) where id=o.id;
 if cd is not null then
  update orders set code=cd where id=o.id;
  cm:=round((sub-disc)*coalesce((rule->>'commission_pct')::numeric,0),2);
  if not coalesce((rule->>'own')::boolean,false) then perform app_commission_pending(o.id,(rule->>'owner')::uuid,cm,'عمولة كود '||cd);end if;
 end if;
 if offer is not null then insert into order_campaigns(order_id,campaign_id,snapshot) values(o.id,(offer->>'id')::uuid,offer||jsonb_build_object('applied_discount',least(disc,coalesce((offer->>'discount')::numeric,0))));end if;
 t:=_wf_order_task(o.id,p_assignee);
 return o.id;
end$function$
;
CREATE OR REPLACE FUNCTION public.app_order_assign(p_order uuid, p_user uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$declare o orders;t uuid;begin
 perform _access_need('online_manage');
 perform need('ord',2);select * into o from orders where id=p_order for update;
 if not found then raise exception 'الطلب غير موجود';end if;perform need_loc(o.source_location);
 if o.status='out_for_delivery' and o.sale_id is null then
  update orders set status='confirmed' where id=o.id;
 end if;
 select id into t from fulfillment_tasks where order_id=p_order;
 if t is null then t:=_wf_order_task(p_order,p_user);else perform app_fulfillment_assign(t,p_user);end if;return t;
end$function$
;
CREATE OR REPLACE FUNCTION public.pos_order_confirm(p_order uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$declare o orders;begin
 perform _access_need('online_manage');
 perform need('ord',2);select * into o from orders where id=p_order for update;
 if not found then raise exception 'الطلب غير موجود';end if;perform need_loc(o.source_location);
 if o.status not in('new','confirmed') and not(o.status='out_for_delivery' and o.sale_id is null) then raise exception 'الطلب غير قابل للاعتماد';end if;
 update orders set status='confirmed',confirmed_at=coalesce(confirmed_at,now()),confirmed_by=coalesce(confirmed_by,auth.uid()) where id=o.id;
 perform _wf_order_task(o.id);
end$function$
;
CREATE OR REPLACE FUNCTION public.pos_order_deliver(p_order uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o orders;rate numeric;earn numeric;pts numeric;bal numeric;
begin
 perform _access_need('online_manage');
 perform need('ord',2);select * into o from orders where id=p_order for update;
 if not found then raise exception 'الطلب غير موجود';end if;perform need_loc(o.source_location);
 if o.status='delivered' then return o.sale_id;end if;
 if o.status<>'out_for_delivery' or o.sale_id is null then raise exception 'أكد خروجه مع الشحن أولًا من الموظف المكلف';end if;
 -- Delivery affects customer loyalty and status only; revenue and stock were posted at dispatch.
 if o.customer_id is not null then
  select points_lifetime,cashback_balance into pts,bal from customers where user_id=o.customer_id for update;
  rate:=site_tier_rate(pts);earn:=round((o.subtotal-o.discount)*rate,2);
  update orders set status='delivered',delivered_at=now(),cashback_earned=earn,points_earned=(o.subtotal-o.discount) where id=o.id;
  if earn>0 then insert into cashback_ledger(customer_id,order_id,kind,amount,points,balance_after,note)
   values(o.customer_id,o.id,'earn',earn,o.subtotal-o.discount,coalesce(bal,0)+earn,'كاش باك طلب #'||o.order_no);end if;
  update customers set cashback_balance=coalesce(bal,0)+earn,points_lifetime=coalesce(pts,0)+o.subtotal-o.discount,updated_at=now() where user_id=o.customer_id;
 else update orders set status='delivered',delivered_at=now() where id=o.id;end if;
 return o.sale_id;
end$function$
;
CREATE OR REPLACE FUNCTION public.pos_order_cancel(p_order uuid, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$begin
 perform _access_need('online_cancel');
 perform app_online_cancel(p_order,coalesce(p_reason,'إلغاء الطلب قبل الصرف'),false,gen_random_uuid());
end$function$
;
CREATE OR REPLACE FUNCTION public.app_online_cancel(p_order uuid, p_reason text, p_received_back boolean, p_request uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$declare o orders;t fulfillment_tasks;has_out boolean;begin
 perform _access_need('online_cancel');
 perform need('ord',2);select * into o from orders where id=p_order for update;
 if not found then raise exception 'الطلب غير موجود';end if;perform need_loc(o.source_location);
 select * into t from fulfillment_tasks where order_id=o.id for update;
 if o.status='cancelled' then return;end if;
 if o.status in('delivered','returned') then raise exception 'طلب متسلم؛ استخدم المرتجع أو مراجعة الفاتورة';end if;
 if length(trim(coalesce(p_reason,'')))<3 or p_request is null then raise exception 'اكتب سبب الإلغاء';end if;
 select exists(select 1 from fulfillment_items where task_id=t.id and dispatched_qty>0) into has_out;
 if has_out then
  perform need('ord',3);
  if not coalesce(p_received_back,false) then raise exception 'البضاعة خرجت بالفعل؛ أكد رجوعها فعليًا للمخزن أولًا';end if;
  if o.sale_id is not null then perform need('rep',3);end if;
 end if;
 perform _wf_order_cancel_legacy(o.id,p_reason);
 if has_out then
  if o.sale_id is not null then perform app_sale_void(o.sale_id,p_reason);else perform _undo_moves(t.stock_ref,'رجوع طلب ملغي: '||p_reason,false);end if;
 end if;
 if t.id is not null then
  update fulfillment_tasks set state='cancelled',cancelled_at=now(),cancelled_by=auth.uid() where id=t.id;
  insert into fulfillment_events(task_id,action,actor,request_id,payload) values(t.id,'order_cancelled',auth.uid(),p_request,jsonb_build_object('reason',p_reason,'received_back',has_out));
  perform _wf_notify(t.id,t.assigned_to,'إلغاء طلب #'||o.order_no,p_reason);
 end if;
end$function$
;
CREATE OR REPLACE FUNCTION public.app_transfer_plan(p_from text, p_to text, p_assignee uuid, p_items jsonb, p_note text, p_request uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t fulfillment_tasks;x record;
begin
 perform _access_need('dispatch_add');
 perform need('dispatch_plan',2);perform need_loc(p_from);
 if p_request is null then raise exception 'رقم العملية ناقص';end if;
 perform pg_advisory_xact_lock(hashtext(p_request::text));
 select f.* into t from fulfillment_events e join fulfillment_tasks f on f.id=e.task_id where e.request_id=p_request;
 if found then if t.kind<>'transfer' or t.created_by is distinct from auth.uid() or not exists(select 1 from fulfillment_events where request_id=p_request and action='created') then raise exception 'رقم العملية مستخدم';end if;return t.id;end if;
 if p_from=p_to or not exists(select 1 from locations where id=p_to and not closed) or not exists(select 1 from locations where id=p_from and not closed) then raise exception 'حدد المخزن والفرع المستلم';end if;
 if not exists(select 1 from profiles where user_id=p_assignee and active) then raise exception 'اختار موظفًا نشطًا للتنفيذ';end if;
 perform _items(p_items);
 if not exists(select 1 from _items(p_items)) then raise exception 'اختار الأصناف';end if;
 if exists(select 1 from _items(p_items) i join bundles b on b.product_id=i.product_id) then raise exception 'تحويلات الفروع تكون بالأصناف الفعلية وليس العروض';end if;
 insert into fulfillment_tasks(kind,from_location,to_location,created_by,assigned_to,note)
 values('transfer',p_from,p_to,auth.uid(),p_assignee,left(p_note,1000)) returning * into t;
 for x in select * from _items(p_items) order by product_id loop perform _wf_add_item(t.id,x.product_id,x.qty);end loop;
 insert into fulfillment_events(task_id,action,actor,request_id,payload) values(t.id,'created',auth.uid(),p_request,jsonb_build_object('from',p_from,'to',p_to,'items',p_items));
 perform _wf_notify(t.id,p_assignee,'تكليف صرف #'||t.task_no,'من '||(select name from locations where id=p_from)||' إلى '||(select name from locations where id=p_to)||' — لا خصم قبل تأكيدك.');
 return t.id;
end$function$
;
CREATE OR REPLACE FUNCTION public.app_transfer_correct(p_task uuid, p_item uuid, p_qty integer, p_reason text, p_request uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$declare t fulfillment_tasks;i fulfillment_items;delta integer;x record;e fulfillment_events;begin
 perform _access_need('dispatch_correct');
 perform need('dispatch_plan',3);
 select * into t from fulfillment_tasks where id=p_task for update;
 if not found or t.kind<>'transfer' then raise exception 'التصحيح لتحويلات الفروع فقط';end if;
 perform need_loc(t.from_location);
 if t.state not in ('dispatched','corrected','cancelled') then raise exception 'أكمل الصرف أو اقفل المتبقي قبل التصحيح';end if;
 if p_request is null then raise exception 'رقم العملية ناقص';end if;
 perform pg_advisory_xact_lock(hashtext(p_request::text));select * into e from fulfillment_events where request_id=p_request;
 if found then if e.action<>'corrected' or e.task_id<>t.id or e.actor<>auth.uid() then raise exception 'رقم العملية مستخدم';end if;return;end if;
 select * into i from fulfillment_items where id=p_item and task_id=t.id;
 if not found or p_qty is null or p_qty<0 or p_qty>100000 or length(trim(coalesce(p_reason,'')))<3 then raise exception 'راجع الكمية واكتب سبب التصحيح';end if;
 delta:=p_qty-i.dispatched_qty;
 perform 1 from stock s where location_id in(t.from_location,t.to_location) and product_id in(select product_id from fulfillment_parts where item_id=i.id) order by location_id,product_id for update;
 for x in select * from fulfillment_parts where item_id=i.id order by product_id loop
  if delta<>0 then
   if delta>0 then
    perform _move(t.from_location,x.product_id,-delta*x.qty,'adjust',t.id,'تصحيح تكليف #'||t.task_no||': '||left(p_reason,500),false,my_name());
    perform _move(t.to_location,x.product_id,delta*x.qty,'adjust',t.id,'تصحيح تكليف #'||t.task_no||': '||left(p_reason,500),false,my_name());
   else
    perform _move(t.to_location,x.product_id,delta*x.qty,'adjust',t.id,'تصحيح تكليف #'||t.task_no||': '||left(p_reason,500),false,my_name());
    perform _move(t.from_location,x.product_id,-delta*x.qty,'adjust',t.id,'تصحيح تكليف #'||t.task_no||': '||left(p_reason,500),false,my_name());
   end if;
  end if;
 end loop;
 update fulfillment_items set dispatched_qty=p_qty where id=i.id;
 update fulfillment_tasks set state=case when state='cancelled' then state else 'corrected' end where id=t.id;
 insert into fulfillment_events(task_id,action,actor,request_id,payload) values(t.id,'corrected',auth.uid(),p_request,jsonb_build_object('item_id',i.id,'before',i.dispatched_qty,'after',p_qty,'reason',left(p_reason,500)));
 perform _wf_notify(t.id,t.assigned_to,'تصحيح صرف #'||t.task_no,_wf_person(auth.uid())||' صحح '||i.name||' من '||i.dispatched_qty||' إلى '||p_qty);
end$function$
;
CREATE OR REPLACE FUNCTION public._wf_allowed(t fulfillment_tasks, editing boolean DEFAULT false)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 select coalesce(my_role() is not null and ((not editing and t.assigned_to=auth.uid()) or
   (can_loc(t.from_location) and my_perm(case when t.kind='order' then 'ord' else 'dispatch_plan' end)>=case when editing then 2 else 1 end and (not editing or my_perm(case when t.kind='order' then 'online_manage' else 'dispatch_edit' end)>=1))),false)
$function$
;
CREATE OR REPLACE FUNCTION public.app_fulfillment_dispatch(p_task uuid, p_items jsonb, p_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t fulfillment_tasks;o orders;e fulfillment_events;line fulfillment_items;v jsonb;pid uuid;q integer;x record;all_done boolean;sid uuid;
begin
 perform _access_need('task_execute');
 if my_role() is null then raise exception 'غير مسموح';end if;
 if p_request is null then raise exception 'رقم العملية ناقص';end if;
 select * into t from fulfillment_tasks where id=p_task;
 if not found then raise exception 'التكليف غير موجود';end if;
 -- Consistent lock order across dispatch, cancel, and order status actions.
 if t.order_id is not null then select * into o from orders where id=t.order_id for update;end if;
 select * into t from fulfillment_tasks where id=p_task for update;
 perform pg_advisory_xact_lock(hashtext(p_request::text));
 select * into e from fulfillment_events where request_id=p_request;
 if found then
  if e.action<>'dispatched' or e.task_id<>p_task or e.actor<>auth.uid() then raise exception 'رقم العملية مستخدم';end if;
  return jsonb_build_object('id',t.id,'already_done',true,'state',t.state);
 end if;
 if t.assigned_to is distinct from auth.uid() then raise exception 'التنفيذ للموظف المكلف فقط';end if;
 if t.state not in ('queued','partial') then raise exception 'التكليف تم تنفيذه أو إلغاؤه';end if;
 if exists(select 1 from locations where id in(t.from_location,t.to_location) and closed) then raise exception 'المخزن أو الفرع المستلم مقفول';end if;
 if t.order_id is not null and o.status not in ('confirmed') then raise exception 'اعتمد الطلب أولًا قبل صرفه';end if;
 if p_items is not null and (jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0) then raise exception 'حدد الأصناف المنصرفة';end if;
 if p_items is null then
  select jsonb_agg(jsonb_build_object('item_id',id,'qty',requested_qty-dispatched_qty) order by id) into p_items from fulfillment_items where task_id=t.id and requested_qty>dispatched_qty;
 end if;
 if p_items is null then raise exception 'مفيش كمية متبقية';end if;
 if (select count(*)<>count(distinct j.value->>'item_id') from jsonb_array_elements(p_items) j(value)) then raise exception 'الصنف مكرر';end if;
 for v in select * from jsonb_array_elements(p_items) loop
  pid:=(v->>'item_id')::uuid;q:=(v->>'qty')::integer;
  select * into line from fulfillment_items where id=pid and task_id=t.id;
  if not found or q is null or q<=0 or q<>line.requested_qty-line.dispatched_qty then raise exception 'راجع كمية الصنف المنصرف';end if;
 end loop;
 -- Lock all required source/destination rows in a fixed order before any movement.
 perform 1 from stock s where s.location_id in(t.from_location,t.to_location) and s.product_id in
  (select f.product_id from fulfillment_parts f where f.item_id in(select (j.value->>'item_id')::uuid from jsonb_array_elements(p_items) j(value))) order by s.location_id,s.product_id for update;
 for v in select j.value from jsonb_array_elements(p_items) j(value) order by j.value->>'item_id' loop
  q:=(v->>'qty')::integer;select * into line from fulfillment_items where id=(v->>'item_id')::uuid;
  for x in select * from fulfillment_parts where item_id=line.id order by product_id loop
   perform _move(t.from_location,x.product_id,-q*x.qty,case when t.kind='transfer' then 'issue_out' when line.gift then 'gift' else 'sale' end,
    case when t.kind='order' then t.stock_ref else t.id end,'تكليف #'||t.task_no||coalesce(' إلى '||(select name from locations where id=t.to_location),''),false,my_name());
   if t.kind='transfer' then perform _move(t.to_location,x.product_id,q*x.qty,'issue_in',t.id,'تكليف #'||t.task_no,false,my_name());end if;
  end loop;
  update fulfillment_items set dispatched_qty=dispatched_qty+q,dispatched_at=now(),dispatched_by=auth.uid() where id=line.id;
 end loop;
 select not exists(select 1 from fulfillment_items where task_id=t.id and dispatched_qty<requested_qty) into all_done;
 update fulfillment_tasks set state=case when all_done then 'dispatched' else 'partial' end,
  dispatched_at=case when all_done then now() else dispatched_at end,dispatched_by=case when all_done then auth.uid() else dispatched_by end where id=t.id;
 if all_done and t.order_id is not null then sid:=_wf_book_order(t.order_id);end if;
 insert into fulfillment_events(task_id,action,actor,request_id,payload) values(t.id,'dispatched',auth.uid(),p_request,jsonb_build_object('items',p_items,'complete',all_done,'sale_id',sid));
 perform _wf_notify(t.id,t.created_by,case when all_done then 'اكتمل صرف التكليف #' else 'صرف جزئي للتكليف #' end||t.task_no,
  my_name()||' أكد الصرف في '||to_char(now() at time zone 'Africa/Cairo','YYYY-MM-DD HH24:MI'));
 return jsonb_build_object('id',t.id,'state',case when all_done then 'dispatched' else 'partial' end,'sale_id',sid);
end$function$
;
CREATE OR REPLACE FUNCTION public.app_fulfillment_assign(p_task uuid, p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$declare t fulfillment_tasks;begin
 select * into t from fulfillment_tasks where id=p_task for update;
 if not found or not _wf_allowed(t,true) then raise exception 'غير مسموح';end if;
 if t.state not in ('queued','partial') then raise exception 'التكليف مقفول';end if;
 if not exists(select 1 from profiles where user_id=p_user and active) then raise exception 'الموظف غير متاح';end if;
 update fulfillment_tasks set assigned_to=p_user,revision=revision+1 where id=t.id;
 if t.assigned_to is not null and t.assigned_to<>p_user then perform _wf_notify(t.id,t.assigned_to,'تم تغيير المكلف بالتكليف #'||t.task_no,'راجع التكليفات الحالية؛ التنفيذ أصبح للموظف الجديد.');end if;
 insert into fulfillment_events(task_id,action,actor,payload) values(t.id,'assigned',auth.uid(),jsonb_build_object('from',t.assigned_to,'to',p_user));
 perform _wf_notify(t.id,p_user,'تكليف تجهيز #'||t.task_no,'تم إسناد التكليف إليك. راجع الأصناف وأكد الصرف الفعلي.');
end$function$
;
CREATE OR REPLACE FUNCTION public.app_fulfillment_tracking(p_task uuid, p_url text, p_code text, p_carrier text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$declare t fulfillment_tasks;u text:=nullif(trim(coalesce(p_url,'')),'');begin
 select * into t from fulfillment_tasks where id=p_task;
 if not found or not ((can_loc(t.from_location) and my_perm(case when t.kind='order' then 'online_track' else 'dispatch_edit' end)>=1) or (my_role() is not null and my_perm('task_track')>=1 and t.assigned_to=auth.uid())) then raise exception 'غير مسموح';end if;
 if t.order_id is not null then perform 1 from orders where id=t.order_id for update;end if;
 select * into t from fulfillment_tasks where id=p_task for update;
 if not ((can_loc(t.from_location) and my_perm(case when t.kind='order' then 'online_track' else 'dispatch_edit' end)>=1) or (my_role() is not null and my_perm('task_track')>=1 and t.assigned_to=auth.uid())) then raise exception 'غير مسموح';end if;
 if u is not null and (u!~*'^https?://[^[:space:]]+$' or length(u)>2000) then raise exception 'رابط التتبع لازم يبدأ بـ https:// أو http://';end if;
 update fulfillment_tasks set tracking_url=u,tracking_code=left(nullif(trim(p_code),''),200),carrier=left(nullif(trim(p_carrier),''),100) where id=t.id;
 if t.order_id is not null then update orders set tracking_url=u,tracking_code=left(nullif(trim(p_code),''),200),carrier=left(nullif(trim(p_carrier),''),100) where id=t.order_id;end if;
 insert into fulfillment_events(task_id,action,actor,payload) values(t.id,'tracking',auth.uid(),jsonb_build_object('url',u,'code',p_code,'carrier',p_carrier));
end$function$
;
CREATE OR REPLACE FUNCTION public.app_fulfillment_config(p jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$declare c fulfillment_config;u uuid;l text;begin
 if greatest(my_perm('dispatch_plan'),my_perm('ord'))<1 then raise exception 'غير مسموح';end if;
 if p is not null then
  perform _access_need('dispatch_config');
  perform need('dispatch_plan',3);l:=p->>'warehouse';u:=nullif(p->>'assignee','')::uuid;perform need_loc(l);
  if not exists(select 1 from locations where id=l and not closed) then raise exception 'المخزن غير متاح';end if;
  if u is not null and not exists(select 1 from profiles where user_id=u and active) then raise exception 'الموظف غير متاح';end if;
  update fulfillment_config set warehouse=l,default_assignee=u where singleton;
 end if;
 select * into c from fulfillment_config where singleton;
 return jsonb_build_object('warehouse',c.warehouse,'assignee',c.default_assignee);
end$function$
;
CREATE OR REPLACE FUNCTION public._wf_task_json(t fulfillment_tasks, p_details boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 select to_jsonb(t)||jsonb_build_object('creator',_wf_person(t.created_by),'assignee',case when t.assigned_to is not null then _wf_person(t.assigned_to) end,
 'from_name',(select name from locations where id=t.from_location),'to_name',(select name from locations where id=t.to_location),
 'can_plan',_wf_allowed(t,true),'can_edit_quantities',t.kind='transfer' and _wf_allowed(t,true),'can_cancel',t.kind='transfer' and can_loc(t.from_location) and my_perm('dispatch_cancel')>=1,'can_track',(can_loc(t.from_location) and my_perm(case when t.kind='order' then 'online_track' else 'dispatch_edit' end)>=1) or (t.assigned_to=auth.uid() and my_perm('task_track')>=1),'can_execute',my_perm('task_execute')>=1 and t.assigned_to=auth.uid() and t.state in('queued','partial'),
 'can_correct',t.kind='transfer' and my_perm('dispatch_plan')>=3 and my_perm('dispatch_correct')>=1 and can_loc(t.from_location),
 'order',(select jsonb_build_object('id',o.id,'number',o.order_no,'channel',o.channel,'name',o.name,'phone',o.phone,'phone_alt',o.phone_alt,
  'governorate',o.governorate,'address',o.address,'subtotal',o.subtotal,'discount',o.discount,'shipping',o.shipping,'total',o.total,'status',o.status,'sale_id',o.sale_id,'note',o.note) from orders o where o.id=t.order_id),
 'items',(select coalesce(jsonb_agg(to_jsonb(i)||jsonb_build_object('code',p.code,'image',p.image,'executor',case when i.dispatched_by is not null then _wf_person(i.dispatched_by) end,
  'available',(select min(floor(coalesce(s.qty,0)::numeric/f.qty)) from fulfillment_parts f left join stock s on s.product_id=f.product_id and s.location_id=t.from_location where f.item_id=i.id)) order by i.gift,i.name),'[]') from fulfillment_items i join products p on p.id=i.product_id where i.task_id=t.id),
 'events',case when p_details then (select coalesce(jsonb_agg(to_jsonb(e)||jsonb_build_object('actor_name',_wf_person(e.actor)) order by at desc),'[]') from fulfillment_events e where task_id=t.id) else '[]' end)
$function$
;

-- Confirmation receives an item identity, never a freely editable quantity.
create function app_fulfillment_confirm(p_task uuid,p_item uuid,p_revision bigint,p_request uuid) returns jsonb language plpgsql security definer set search_path=public as $$declare t fulfillment_tasks;e fulfillment_events;items jsonb;begin
 perform _access_need('task_execute');select * into t from fulfillment_tasks where id=p_task;if not found then raise exception 'التكليف غير موجود';end if;
 if t.order_id is not null then perform 1 from orders where id=t.order_id for update;end if;
 select * into t from fulfillment_tasks where id=p_task for update;
 if t.assigned_to is distinct from auth.uid() then raise exception 'التنفيذ للموظف المكلف فقط';end if;
 if p_request is null then raise exception 'رقم العملية ناقص';end if;perform pg_advisory_xact_lock(hashtext(p_request::text));
 select * into e from fulfillment_events where request_id=p_request;
 if found then if e.task_id<>p_task or e.actor<>auth.uid() or e.action<>'dispatched' then raise exception 'رقم العملية مستخدم';end if;return jsonb_build_object('id',p_task,'already_done',true,'state',t.state);end if;
 if p_revision is distinct from t.revision then raise exception 'التكليف اتعدل؛ افتحه وراجع الأعداد الجديدة قبل التأكيد' using errcode='BH412';end if;
 if p_item is not null then
  select jsonb_build_array(jsonb_build_object('item_id',id,'qty',requested_qty-dispatched_qty)) into items from fulfillment_items where id=p_item and task_id=p_task and requested_qty>dispatched_qty;
  if items is null then raise exception 'الصنف غير موجود أو تم صرفه';end if;
 end if;
 return app_fulfillment_dispatch(p_task,items,p_request);
end$$;
create function app_fulfillment_quantities(p_task uuid,p_items jsonb,p_reason text,p_request uuid,p_revision bigint) returns void language plpgsql security definer set search_path=public as $$declare t fulfillment_tasks;x jsonb;i fulfillment_items;before_rows jsonb;begin
 perform _access_need('dispatch_edit');perform need('dispatch_plan',2);
 select * into t from fulfillment_tasks where id=p_task for update;if not found or t.kind<>'transfer' or t.state not in('queued','partial') then raise exception 'التكليف غير متاح لتعديل الطلب؛ استخدم تصحيح الصرف للمنفذ فعليًا';end if;
 perform need_loc(t.from_location);perform need_loc(t.to_location);
 if p_request is null or length(trim(coalesce(p_reason,'')))<3 or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)=0 then raise exception 'حدد الكميات واكتب سبب التعديل';end if;
 perform pg_advisory_xact_lock(hashtext(p_request::text));
 if exists(select 1 from fulfillment_events where request_id=p_request) then
 if not exists(select 1 from fulfillment_events where request_id=p_request and task_id=p_task and actor=auth.uid() and action='quantities_edited') then raise exception 'رقم العملية مستخدم';end if;return;end if;
 if (select count(*)<>count(distinct v->>'item_id') from jsonb_array_elements(p_items) v) then raise exception 'الصنف مكرر';end if;
 if p_revision is distinct from t.revision then raise exception 'التكليف اتعدل؛ افتحه وراجع الأعداد الجديدة قبل التأكيد' using errcode='BH412';end if;
 select jsonb_agg(to_jsonb(a) order by a.id) into before_rows from fulfillment_items a where task_id=p_task;
 for x in select * from jsonb_array_elements(p_items) loop
  select * into i from fulfillment_items where id=(x->>'item_id')::uuid and task_id=p_task for update;
  if not found or (x->>'qty') is null or (x->>'qty')!~'^[1-9][0-9]{0,5}$' or (x->>'qty')::int<i.dispatched_qty or (i.requested_qty>i.dispatched_qty and (x->>'qty')::int<=i.dispatched_qty) then raise exception 'لا تنقص المطلوب عن المنصرف، ولإغلاق المتبقي استخدم إلغاء التكليف';end if;
  if i.requested_qty=i.dispatched_qty and (x->>'qty')::int<>i.requested_qty then raise exception 'صنف تم صرفه؛ استخدم تصحيح الصرف';end if;
  update fulfillment_items set requested_qty=(x->>'qty')::int where id=i.id;
 end loop;
 update fulfillment_tasks set revision=revision+1 where id=p_task;
 insert into fulfillment_events(task_id,action,actor,request_id,payload) values(p_task,'quantities_edited',auth.uid(),p_request,jsonb_build_object('before',before_rows,'items',p_items,'reason',p_reason));
 perform _wf_notify(p_task,t.assigned_to,'تعديل أعداد تكليف #'||t.task_no,p_reason||' — راجع الأعداد الجديدة قبل التنفيذ.');
end$$;
create function app_export_authorize() returns boolean language plpgsql stable security definer set search_path=public as $$begin perform _access_need('export_data');return true;end$$;
create function app_my_capabilities() returns jsonb language sql stable security definer set search_path=public as $$select jsonb_build_object('user_id',auth.uid(),'role',my_role(),'perms',_perms(auth.uid()),'locs',to_jsonb(my_locs()),'location_id',my_loc())$$;
create function _access_order_read(p_customer uuid,p_location text) returns boolean language sql stable security definer set search_path=public as $$select (auth.uid() is not null and p_customer=auth.uid()) or (my_perm('ord')>=1 and can_loc(coalesce(p_location,(select warehouse from fulfillment_config where singleton))))$$;
drop policy if exists orders_read on orders;
create policy orders_read on orders for select to authenticated using(_access_order_read(customer_id,source_location));
create function app_permission_log() returns jsonb language plpgsql stable security definer set search_path=public as $$begin if my_role() is distinct from 'manager' then raise exception 'غير مسموح';end if;return(select coalesce(jsonb_agg(to_jsonb(a)||jsonb_build_object('actor_name',case when a.actor is null then 'النظام' else _wf_person(a.actor) end,'subject_name',case when a.subject_type='job' then coalesce((select name from jobs where key=a.subject_key),a.subject_key) else _wf_person(a.subject_key::uuid) end) order by at desc),'[]') from(select * from access_audit order by at desc limit 100)a);end$$;


alter function app_job_save(text,text,boolean,jsonb) rename to _access_job_save_legacy;
create function app_job_save(p_key text,p_name text,p_all_locs boolean,p_perms jsonb) returns text language plpgsql security definer set search_path=public as $$declare before_row jsonb;after_row jsonb;k text;begin
 select to_jsonb(j) into before_row from jobs j where key=p_key;
 k:=_access_job_save_legacy(p_key,p_name,p_all_locs,_access_normalize(p_perms));select to_jsonb(j) into after_row from jobs j where key=k;
 if before_row is distinct from after_row then insert into access_audit(actor,subject_type,subject_key,before_data,after_data,reason) values(auth.uid(),'job',k,before_row,after_row,'تعديل الوظيفة والصلاحيات');end if;return k;
end$$;
alter function app_person_save(uuid,text,text,text,text,text,text[],jsonb,boolean) rename to _access_person_save_legacy;
create function app_person_save(p_user uuid,p_name text,p_phone text,p_email text,p_job text,p_location text,p_locs text[],p_perms jsonb,p_active boolean) returns void language plpgsql security definer set search_path=public as $$declare b jsonb;a jsonb;begin
 select jsonb_build_object('job',job,'perms',perms,'locs',locs,'location_id',location_id,'active',active) into b from profiles where user_id=p_user;
 if my_role() is distinct from 'manager' and p_job is not null and p_job is distinct from (b->>'job') then raise exception 'تغيير وظيفة الموظف وصلاحياته للمدير فقط';end if;
 perform _access_person_save_legacy(p_user,p_name,p_phone,p_email,p_job,p_location,p_locs,_access_normalize(p_perms),p_active);
 select jsonb_build_object('job',job,'perms',perms,'locs',locs,'location_id',location_id,'active',active) into a from profiles where user_id=p_user;
 if a is distinct from b then insert into access_audit(actor,subject_type,subject_key,before_data,after_data,reason) values(auth.uid(),'person',p_user::text,b,a,'تعديل صلاحيات الموظف أو فروعه');end if;
end$$;
create or replace function app_job_perm_set(p_key text,p_perm text,p_level integer) returns jsonb language plpgsql security definer set search_path=public as $$declare j jobs;pm jsonb;rule jsonb;rules jsonb:='{"sale_add":["sell",2],"sale_edit":["rep",2],"sale_void":["rep",3],"online_add":["ord",2],"online_manage":["ord",2],"online_cancel":["ord",2],"online_track":["ord",2],"dispatch_add":["dispatch_plan",2],"dispatch_edit":["dispatch_plan",2],"dispatch_cancel":["dispatch_plan",2],"dispatch_correct":["dispatch_plan",3],"dispatch_config":["dispatch_plan",3],"task_execute":[null,0],"task_track":[null,0],"export_data":[null,0],"sale_backdate":["rep",2]}'::jsonb;begin
 if my_role() is distinct from 'manager' or p_key='gm' then raise exception 'غير مسموح';end if;
 if p_level is null or p_level not between 0 and 3 or not p_perm=any(_pages()) then raise exception 'صلاحية غير صحيحة';end if;
 select * into j from jobs where key=p_key for update;if not found then raise exception 'الوظيفة غير موجودة';end if;pm:=j.perms||jsonb_build_object(p_perm,p_level);
 rule:=rules->p_perm;
 if p_level>0 and rule->>0 is not null then pm:=pm||jsonb_build_object(rule->>0,greatest(coalesce((pm->>(rule->>0))::int,0),(rule->>1)::int));end if;
 perform app_job_save(j.key,j.name,j.all_locs,_access_normalize(pm));return(select perms from jobs where key=p_key);
end$$;


CREATE OR REPLACE FUNCTION public.app_transfer_close(p_task uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$declare t fulfillment_tasks;begin
 perform _access_need('dispatch_cancel');
 perform need('dispatch_plan',2);select * into t from fulfillment_tasks where id=p_task for update;
 if not found or t.kind<>'transfer' then raise exception 'التكليف غير موجود';end if;perform need_loc(t.from_location);
 if t.state='cancelled' then return;end if;
 if t.state not in ('queued','partial') or length(trim(coalesce(p_reason,'')))<3 then raise exception 'راجع الحالة واكتب سبب إلغاء المتبقي';end if;
 update fulfillment_tasks set state='cancelled',cancelled_at=now(),cancelled_by=auth.uid() where id=t.id;
 insert into fulfillment_events(task_id,action,actor,payload) values(t.id,'cancelled_remaining',auth.uid(),jsonb_build_object('reason',p_reason));
 perform _wf_notify(t.id,t.assigned_to,'اتقفل التكليف #'||t.task_no,'اتلغى المتبقي فقط؛ الكميات التي صُرفت ما زالت مسجلة.');
end$function$
;
CREATE OR REPLACE FUNCTION public.app_fulfillment_people()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$begin
 if greatest(my_perm('dispatch_add'),my_perm('dispatch_edit'),my_perm('online_add'),my_perm('online_manage'))<1 then raise exception 'غير مسموح';end if;
 if greatest(my_perm('dispatch_plan'),my_perm('ord'))<2 then raise exception 'غير مسموح';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',p.user_id,'name',_wf_person(p.user_id),'code',p.employee_code,'job',j.name) order by p.username),'[]')
 from profiles p left join jobs j on j.key=p.job where p.active and coalesce((_perms(p.user_id)->>'task_execute')::int,0)>=1);
end$function$
;
-- Old quantity-bearing dispatch endpoint is internal; public confirmation derives approved quantities.
revoke all on function app_fulfillment_dispatch(uuid,jsonb,uuid) from public,anon,authenticated;
do $$declare r record;begin for r in select p.oid::regprocedure sig,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (p.proname like '\_access\_%' escape '\' or p.proname in('app_fulfillment_confirm','app_fulfillment_quantities','app_export_authorize','app_my_capabilities','app_permission_log','app_job_save','app_job_perm_set','app_person_save')) loop
 execute 'revoke all on function '||r.sig||' from public,anon,authenticated';
 if r.proname like 'app_%' or r.proname='_access_order_read' then execute 'grant execute on function '||r.sig||' to authenticated';end if;
 end loop;end$$;
notify pgrst,'reload schema';
commit;
