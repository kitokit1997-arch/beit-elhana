-- ربط فاتورة الكاشير بالعميل: نقاط وكاش باك + لينك يكمّل بيه تسجيله على الموقع.
-- إضافات بس: مفيش بيانات قديمة بتتغير، والنسخة القديمة من الكاشير بتفضل شغالة.

alter table public.sales
  add column if not exists customer_id uuid references public.customers(user_id) on delete set null,
  add column if not exists points_earned numeric not null default 0,
  add column if not exists cashback_earned numeric not null default 0,
  add column if not exists cashback_rate numeric;
create index if not exists sales_customer on public.sales(customer_id) where customer_id is not null;
alter table public.cashback_ledger
  add column if not exists sale_id uuid references public.sales(id) on delete set null;

-- لينكات التسجيل: محدش بيقراها مباشرة، الدوال بس
create table if not exists public.customer_links(
  token text primary key,
  customer_id uuid not null references public.customers(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '90 days',
  used_at timestamptz,
  used_by uuid
);
alter table public.customer_links enable row level security;
revoke all on public.customer_links from public, anon, authenticated;

-- نقاط الفاتورة = المدفوع ناقص المرتجع. بتتحسب تاني لوحدها مع أي تعديل أو مرتجع
create or replace function public._sale_points_sync(p_sale uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare s sales; ret numeric; pts numeric; cb numeric; dp numeric; dc numeric; bal numeric;
begin
  select * into s from sales where id = p_sale for update;
  if not found or s.customer_id is null then return; end if;
  select coalesce(sum(total),0) into ret from returns where sale_id = p_sale and status = 'posted';
  -- المرتجع متسجل بالسعر قبل الخصم، فبناخد نصيبه من اللي اتدفع فعلًا
  if coalesce(s.subtotal,0) > 0 then ret := ret * coalesce(s.total,0) / s.subtotal; end if;
  pts := greatest(round(coalesce(s.total,0) - ret, 2), 0);
  cb := round(pts * coalesce(s.cashback_rate,0), 2);
  dp := pts - s.points_earned; dc := cb - s.cashback_earned;
  if dp = 0 and dc = 0 then return; end if;
  update customers set points_lifetime = greatest(points_lifetime + dp, 0),
    cashback_balance = greatest(cashback_balance + dc, 0), updated_at = now()
    where user_id = s.customer_id returning cashback_balance into bal;
  insert into cashback_ledger(customer_id, sale_id, kind, amount, points, balance_after, note)
  values (s.customer_id, p_sale, case when dp >= 0 then 'earn' else 'reverse' end, dc, dp, coalesce(bal,0),
    case when dp >= 0 then 'فاتورة كاشير ' else 'تعديل أو مرتجع فاتورة كاشير ' end || upper(right(p_sale::text,6)));
  update sales set points_earned = pts, cashback_earned = cb where id = p_sale;
end $$;

create or replace function public.trg_sale_points() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'DELETE' then
    if old.customer_id is not null and (old.points_earned <> 0 or old.cashback_earned <> 0) then
      update customers set points_lifetime = greatest(points_lifetime - old.points_earned, 0),
        cashback_balance = greatest(cashback_balance - old.cashback_earned, 0), updated_at = now()
        where user_id = old.customer_id;
      insert into cashback_ledger(customer_id, kind, amount, points, balance_after, note)
      select user_id, 'reverse', -old.cashback_earned, -old.points_earned, cashback_balance, 'حذف فاتورة كاشير '||upper(right(old.id::text,6))
        from customers where user_id = old.customer_id;
    end if;
    return old;
  end if;
  perform _sale_points_sync(new.id);
  return new;
end $$;
drop trigger if exists t_sale_points on public.sales;
create trigger t_sale_points after update of total, customer_id on public.sales for each row
  when (new.customer_id is not null and (old.customer_id is null or new.total is distinct from old.total))
  execute function public.trg_sale_points();
drop trigger if exists t_sale_points_del on public.sales;
create trigger t_sale_points_del before delete on public.sales for each row execute function public.trg_sale_points();

create or replace function public.trg_return_points() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.sale_id is not null then perform _sale_points_sync(new.sale_id); end if;
  return new;
end $$;
drop trigger if exists t_return_points on public.returns;
create trigger t_return_points after update of total, status on public.returns for each row execute function public.trg_return_points();

-- عميل اتسجل في الكاشير برقمه، وبعدين فتح حساب على الموقع بنفس الرقم من غير اللينك:
-- الحساب والطلب بيكملوا من غير الرقم بدل ما يقفوا، والنقاط بتتنقل باللينك بس.
create or replace function public.trg_customer_phone() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.phone is null then return new; end if;
  if tg_op = 'UPDATE' and new.phone is not distinct from old.phone then return new; end if;
  if exists(select 1 from auth.users where id = new.user_id)
     and exists(select 1 from customers c where c.phone = new.phone and c.user_id <> new.user_id
                and not exists(select 1 from auth.users u where u.id = c.user_id)) then
    if tg_op = 'UPDATE' then new.phone := old.phone;
    else new.phone := (select phone from customers where user_id = new.user_id); end if;
  end if;
  return new;
end $$;
drop trigger if exists t_customer_phone on public.customers;
create trigger t_customer_phone before insert or update of phone on public.customers for each row execute function public.trg_customer_phone();

-- الكاشير بيكتب الرقم فيظهر اسم العميل ونقاطه
create or replace function public.app_customer_find(p_phone text) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare c customers; ph text := site_phone_norm(p_phone);
begin
  if my_role() is null then raise exception 'غير مسموح'; end if;
  select * into c from customers where phone in (ph, '2'||ph) limit 1;
  if not found then return jsonb_build_object('found', false); end if;
  return jsonb_build_object('found', true, 'name', c.name, 'points', c.points_lifetime, 'cashback', c.cashback_balance);
end $$;

-- البيع + العميل في خطوة واحدة: يا الاتنين يتسجلوا يا ولا حاجة
create or replace function public.app_sell_pay_v3(p_location text, p_items jsonb, p_request uuid, p_employee text default null,
  p_discount_pct numeric default 0, p_pay_method text default 'cash', p_code text default null,
  p_cust_name text default null, p_cust_phone text default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare sid uuid; c customers; s sales; ph text := nullif(site_phone_norm(p_cust_phone),'');
  nm text := left(nullif(trim(coalesce(p_cust_name,'')),''),80); reg boolean; tok text;
begin
  if my_role() is null then raise exception 'غير مسموح'; end if;
  if p_request is null then raise exception 'رقم العملية ناقص'; end if;
  if ph is not null and ph !~ '^01[0125][0-9]{8}$' then raise exception 'رقم موبايل العميل غير صحيح'; end if;
  perform pg_advisory_xact_lock(hashtext(p_request::text));
  select id into sid from sales where request_id = p_request;
  if not found then
    sid := app_sell_pay_v2(p_location, p_items, p_request, p_employee, p_discount_pct, p_pay_method, p_code);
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
  if my_role() <> 'manager' and s.location_id is distinct from my_loc() then raise exception 'غير مسموح'; end if;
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

-- الموقع: اللي معاه اللينك يشوف بياناته، وبعد التسجيل النقاط بتتنقل لحسابه
create or replace function public.site_link_info(p_token text) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select jsonb_build_object('ok', true, 'name', c.name, 'phone', c.phone, 'points', c.points_lifetime, 'cashback', c.cashback_balance)
    from customer_links l join customers c on c.user_id = l.customer_id
    where l.token = p_token and l.used_at is null and l.expires_at > now()), jsonb_build_object('ok', false))
$$;

create or replace function public.site_link_claim(p_token text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare me uuid := auth.uid(); l customer_links; s customers; d customers;
begin
  if me is null then raise exception 'يجب تسجيل الدخول أولًا'; end if;
  if my_role() is not null then raise exception 'هذا الرابط لحسابات العملاء فقط'; end if;
  select * into l from customer_links where token = p_token for update;
  if found and l.used_by = me then return jsonb_build_object('ok', true, 'points', 0); end if;
  if not found or l.used_at is not null or l.expires_at <= now() then raise exception 'انتهت صلاحية هذا الرابط أو استُخدم من قبل'; end if;
  if exists(select 1 from auth.users where id = l.customer_id) then raise exception 'هذا الرابط مرتبط بحساب آخر'; end if;
  insert into customers(user_id, name) select me, name from customers where user_id = l.customer_id on conflict (user_id) do nothing;
  perform 1 from customers where user_id in (me, l.customer_id) order by user_id for update;
  select * into s from customers where user_id = l.customer_id;
  select * into d from customers where user_id = me;
  update sales set customer_id = me where customer_id = s.user_id;
  update orders set customer_id = me where customer_id = s.user_id;
  update cashback_ledger set customer_id = me where customer_id = s.user_id;
  update commission_entries set customer_id = me where customer_id = s.user_id;
  update customers set referred_by = me where referred_by = s.user_id and user_id <> me;
  update customer_links set customer_id = me, used_at = now(), used_by = me where customer_id = s.user_id;
  delete from customers where user_id = s.user_id;
  update customers set points_lifetime = d.points_lifetime + s.points_lifetime, cashback_balance = d.cashback_balance + s.cashback_balance,
    commission_balance = d.commission_balance + s.commission_balance, commission_pending = d.commission_pending + s.commission_pending,
    code = coalesce(d.code, s.code), phone = coalesce(d.phone, s.phone), address = coalesce(d.address, s.address), updated_at = now()
    where user_id = me;
  return jsonb_build_object('ok', true, 'points', s.points_lifetime, 'cashback', s.cashback_balance);
end $$;

-- مستوى العميل بيحسب مشتريات الكاشير مع طلبات الموقع
create or replace function public.app_customer_level(p_customer uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare win int := coalesce((select value::int from app_settings where key='level_window_days'),90);
  spent numeric := 0; lv record;
begin
  select coalesce(sum(total),0) into spent from orders
   where customer_id = p_customer and coalesce(status,'') <> 'cancelled'
     and placed_at >= now() - (win || ' days')::interval;
  spent := spent + coalesce((select sum(points_earned) from sales where customer_id = p_customer and created_at >= now() - (win || ' days')::interval),0);
  select * into lv from customer_levels where min_total <= spent order by min_total desc limit 1;
  return jsonb_build_object('spent',round(spent,2),'window',win,'level',coalesce(lv.name,'—'),'discount',coalesce(lv.discount_pct,0));
end $$;

revoke all on function public._sale_points_sync(uuid), public.trg_sale_points(), public.trg_return_points(), public.trg_customer_phone(),
  public.app_customer_find(text), public.app_sell_pay_v3(text,jsonb,uuid,text,numeric,text,text,text,text),
  public.site_link_info(text), public.site_link_claim(text) from public, anon, authenticated;
grant execute on function public.app_customer_find(text), public.app_sell_pay_v3(text,jsonb,uuid,text,numeric,text,text,text,text), public.site_link_claim(text) to authenticated;
grant execute on function public.site_link_info(text) to anon, authenticated;
notify pgrst, 'reload schema';
