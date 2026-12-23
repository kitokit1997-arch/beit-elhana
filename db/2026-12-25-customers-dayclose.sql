-- بطاقة العميل وخصم المستوى + لوكيشن الحضور + تقفيلة اليوم + كيو آر الموقع.
-- بيتشغّل بعد 2026-12-24-staff-roles.sql، وينفع يتشغّل أكتر من مرة. إضافات بس: مفيش فاتورة ولا رصيد ولا عميل بيتغير.

alter table public.customer_levels
  add column if not exists buyer_pct numeric check (buyer_pct between 0 and 1),
  add column if not exists commission_pct numeric check (commission_pct between 0 and 1);
alter table public.sales
  add column if not exists level_discount numeric not null default 0,
  add column if not exists code_discount numeric not null default 0;
alter table public.attendance
  add column if not exists in_lat float8, add column if not exists in_lng float8, add column if not exists in_acc float8, add column if not exists in_dist int,
  add column if not exists out_lat float8, add column if not exists out_lng float8, add column if not exists out_acc float8, add column if not exists out_dist int;
alter table public.locations
  add column if not exists lat float8, add column if not exists lng float8, add column if not exists radius_m int not null default 200;
insert into public.app_settings(key, value) values ('level_window_days','180'), ('site_qr_url','https://beit-elhana-live.vercel.app/') on conflict (key) do nothing;
update public.app_settings set value = '180', updated_at = now() where key = 'level_window_days' and value = '90';

-- ========== العميل والكود ==========
-- المستوى من مشتريات الكاشير وطلبات الموقع اللي اتسلمت بس (طلب لسه جديد مايرفعش المستوى)
create or replace function public._tier(p_id uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  with w as (select coalesce((select nullif(value,'')::int from app_settings where key = 'level_window_days'),180) d),
  s as (select round(coalesce((select sum(total) from orders where customer_id = p_id and status = 'delivered' and placed_at >= now() - make_interval(days => d)),0)
      + coalesce((select sum(points_earned) from sales where customer_id = p_id and created_at >= now() - make_interval(days => d)),0),2) v from w),
  l as (select c.* from customer_levels c, s where min_total <= v order by min_total desc limit 1),
  p as (select least(greatest(coalesce((select discount_pct from l),0),0),1) own,
    coalesce((select buyer_pct from l), (select nullif(value,'')::numeric from app_settings where key = 'code_buyer_discount'), 0.01) buy,
    coalesce((select commission_pct from l), (select nullif(value,'')::numeric from app_settings where key = 'code_owner_commission'), 0.01) com)
  select jsonb_build_object('spent',v,'window',d,'window_days',d,'level',coalesce((select name from l),'—'),'discount',own,'own_pct',own,
    'buyer_pct',least(greatest(buy,0),1),'commission_pct',least(greatest(com,0),1),
    'next',(select jsonb_build_object('name',name,'min_total',min_total,'left',min_total - v) from customer_levels where min_total > v order by min_total limit 1))
  from w, s, p
$$;

create or replace function public.app_customer_level(p_customer uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if my_perm('cust') < 1 and my_perm('sell') < 2 then raise exception 'غير مسموح'; end if;
  return _tier(p_customer);
end $$;

-- قاعدة الكود في مكان واحد: صاحب الكود بياخد خصم مستواه، وغيره بياخد خصم الكود وصاحبه بياخد العمولة.
-- من غير كود: خصم مستوى المشتري نفسه
create or replace function public._code_rule(p_code text, p_buyer uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare c customers; t jsonb; own boolean; cd text := upper(trim(coalesce(p_code,'')));
begin
  if cd = '' then select * into c from customers where user_id = p_buyer;
  else select * into c from customers where upper(code) = cd; end if;
  t := _tier(c.user_id);
  if c.user_id is null then return jsonb_build_object('found',false,'buyer_pct',t->'buyer_pct','commission_pct',t->'commission_pct'); end if;
  own := coalesce(c.user_id = p_buyer, false);
  return jsonb_build_object('found',true,'own',own,'owner',c.user_id,'owner_name',c.name,'owner_level',t->'level','owner_discount',t->'own_pct',
    'pct',t->case when own then 'own_pct' else 'buyer_pct' end,'buyer_pct',t->'buyer_pct','commission_pct',case when own then to_jsonb(0) else t->'commission_pct' end);
end $$;

create or replace function public.app_code_info(p_code text) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if my_perm('cust') < 1 and my_perm('sell') < 2 then raise exception 'غير مسموح'; end if;
  return _code_rule(p_code, null);
end $$;

-- للموقع: من غير رقم حساب صاحب الكود، و buyer_pct هو خصم اللي بيسأل
create or replace function public.app_code_public(p_code text) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select r - 'owner' - 'pct' || jsonb_build_object('buyer_pct', coalesce(r->'pct', r->'buyer_pct'))
  from _code_rule(p_code, case when trim(p_code) <> '' then auth.uid() end) r
$$;

create or replace function public.app_code_quote(p_code text, p_customer uuid default null, p_phone text default null) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare r jsonb; ph text := nullif(site_phone_norm(p_phone),'');
begin
  perform need('sell',2);
  r := _code_rule(p_code, coalesce(p_customer, (select user_id from customers where phone in (ph, '2'||ph) limit 1)));
  if not (r->>'found')::boolean then return '{"found":false}'; end if;
  return r - 'owner' - 'owner_discount' - 'buyer_pct';
end $$;

create or replace function public._customer_code(p_id uuid) returns text
language plpgsql security definer set search_path to 'public' as $$
declare c text;
begin
  select code into c from customers where user_id = p_id for update;
  if not found then raise exception 'العميل مش موجود'; end if;
  while coalesce(c,'') = '' loop
    c := upper(substr(md5(random()::text || p_id),1,6));
    if exists(select 1 from customers where upper(code) = c) then c := null; else update customers set code = c, updated_at = now() where user_id = p_id; end if;
  end loop;
  return c;
end $$;

create or replace function public.app_customer_code(p_id uuid) returns text
language plpgsql security definer set search_path to 'public' as $$
begin
  if my_perm('cust') < 1 and my_perm('sell') < 2 then raise exception 'غير مسموح'; end if;
  return _customer_code(p_id);
end $$;

create or replace function public.app_customer_find(p_phone text) returns jsonb
language plpgsql volatile security definer set search_path to 'public' as $$
declare c customers; ph text := site_phone_norm(p_phone);
begin
  perform need('sell',2);
  select * into c from customers where phone in (ph, '2'||ph) limit 1;
  if not found then return '{"found":false}'; end if;
  return jsonb_build_object('found',true,'user_id',c.user_id,'code',_customer_code(c.user_id),'name',c.name,'points',c.points_lifetime,'cashback',c.cashback_balance);
end $$;

create or replace function public._card(p_id uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare cd text := _customer_code(p_id);
begin
  return (select _tier(p_id) - 'window' - 'discount' || jsonb_build_object('found',true,'code',cd,'name',name,'points',points_lifetime,'cashback',cashback_balance,
    'commission_balance',commission_balance,'commission_pending',commission_pending) from customers where user_id = p_id);
end $$;

create or replace function public.app_customer_card(p_id uuid default null, p_code text default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare c customers;
begin
  if my_perm('cust') < 1 and my_perm('sell') < 2 then raise exception 'غير مسموح'; end if;
  if p_id is not null then select * into c from customers where user_id = p_id;
  else select * into c from customers where upper(code) = upper(trim(p_code)) and trim(p_code) <> ''; end if;
  if c.user_id is null then return '{"found":false}'; end if;
  return _card(c.user_id) || jsonb_build_object('user_id',c.user_id,'phone',c.phone,'joined',c.created_at,'purchases',
    (select coalesce(jsonb_agg(to_jsonb(x) order by x.at desc),'[]'::jsonb) from (
      select 'sale' kind, s.id, upper(right(s.id::text,6)) no, s.created_at at, s.total, s.location_id place,
        case when exists(select 1 from returns r where r.sale_id = s.id and r.status = 'posted') then 'returned' else 'done' end status from sales s where s.customer_id = c.user_id
      union all select 'order', o.id, o.order_no::text, o.placed_at, o.total, 'الموقع', o.status from orders o where o.customer_id = c.user_id
      order by 4 desc limit 20) x));
end $$;

create or replace function public.site_my_card() returns jsonb
language plpgsql security definer set search_path to 'public' as $$
begin
  if my_role() is not null or not exists(select 1 from customers where user_id = auth.uid()) then return '{"found":false}'; end if;
  return _card(auth.uid());
end $$;

create or replace function public.site_card_public(p_code text) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select jsonb_build_object('found',true,'first_name',coalesce(nullif(first_name,''),split_part(trim(name),' ',1)),'level',t->'level','buyer_pct',t->'buyer_pct')
    from customers, _tier(user_id) t where upper(code) = upper(trim(p_code)) and trim(p_code) <> ''), '{"found":false}')
$$;

create or replace function public.app_site_apply_code(p_order uuid, p_code text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare o orders; r jsonb; bd numeric; cm numeric; pend boolean; cd text := upper(trim(coalesce(p_code,'')));
begin
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'الطلب مش موجود'; end if;
  if coalesce(o.status,'') <> 'new' then raise exception 'الطلب اتأكد خلاص'; end if;
  if o.placed_at < now() - interval '3 hours' then raise exception 'الطلب قديم، الكود مش هيتطبق'; end if;
  if length(o.code) > 0 then raise exception 'الكود اتسجل على الطلب ده قبل كده'; end if;
  r := _code_rule(cd, o.customer_id);
  if cd = '' or not (r->>'found')::boolean then return jsonb_build_object('applied',false,'reason','not_found'); end if;
  bd := round(o.subtotal * (r->>'pct')::numeric, 2);
  cm := round((o.subtotal - bd) * (r->>'commission_pct')::numeric, 2);
  update orders set discount = discount + bd, total = greatest(total - bd, 0), code = cd where id = p_order;
  pend := app_commission_pending(p_order, (r->>'owner')::uuid, cm, 'عمولة كود '||cd);
  return jsonb_build_object('applied',true,'own',r->'own','buyer_discount',bd,'commission',cm,'commission_state','pending','commission_recorded',pend,
    'owner_name',r->'owner_name','owner_level',r->'owner_level','buyer_pct',r->'pct','commission_pct',r->'commission_pct');
end $$;

-- ========== البيع ==========
-- ترتيب الحساب (الشاشة بتحسب زيه بالظبط، والتقريب لقرشين والنص لفوق):
--   ١) خصم المدير = round(المجموع × النسبة ÷ 100, 2)
--   ٢) خصم المستوى أو الكود = round((المجموع − خصم المدير) × pct, 2)
--   ٣) الإجمالي = المجموع − الاتنين، والعمولة = round(الإجمالي × commission_pct, 2)
-- كل ده بيتكتب مرة واحدة مع إنشاء الفاتورة، وإعادة نفس الطلب بترجع نفس الفاتورة بس
create or replace function public.app_sell_pay_v4(p_location text, p_items jsonb, p_request uuid, p_discount_pct numeric default 0, p_pay_method text default 'cash',
  p_code text default null, p_customer uuid default null, p_cust_name text default null, p_cust_phone text default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare sid uuid; c customers; s sales; r jsonb; bd numeric; cm numeric; own boolean; res jsonb; cd text := upper(trim(coalesce(p_code,'')));
  ph text := nullif(site_phone_norm(p_cust_phone),''); nm text := left(trim(coalesce(p_cust_name,'')),80);
begin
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
end $$;

-- ========== المرتجع بعد الخصم ==========
-- gross تمن الأصناف، paid اللي اتدفع فيها فعلًا (من غير الشحن)، done_* اللي رجع قبل كده.
-- المبلغ المسترد = round(paid × الراجع كله ÷ gross, 2) − اللي اترد قبل كده، فمجموع المرتجعات عمره ما يعدي المدفوع
create or replace function public._return_base(p_sale uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('gross',g,'paid',case when s.subtotal is null then g else least(greatest(s.total - coalesce((select sum(shipping) from orders where sale_id = p_sale),0),0),g) end,
    'done_gross',(select coalesce(sum(ri.qty*coalesce(ri.price,si.price,0)),0) from returns r join return_items ri on ri.return_id = r.id
      left join sale_items si on si.sale_id = p_sale and si.product_id = ri.product_id where r.sale_id = p_sale and r.status = 'posted'),
    'done_paid',(select coalesce(sum(total),0) from returns where sale_id = p_sale and status = 'posted'))
  from sales s, (select coalesce(sum(qty*price),0) g from sale_items where sale_id = p_sale) x where s.id = p_sale
$$;
-- نصيب المرتجع الجديد: بيتنده وأصنافه متسجلة وإجماليه لسه صفر
create or replace function public._return_due(p_sale uuid) returns numeric
language sql stable security definer set search_path to 'public' as $$
  select coalesce(greatest(round((b->>'paid')::numeric * least((b->>'done_gross')::numeric, (b->>'gross')::numeric) / nullif((b->>'gross')::numeric,0), 2) - (b->>'done_paid')::numeric, 0), 0) from _return_base(p_sale) b
$$;
create or replace function public.app_return_quote(p_sale uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare l text;
begin
  perform need('move_ret',1);
  select location_id into l from sales where id = p_sale;
  if not found then raise exception 'الفاتورة مش موجودة'; end if;
  perform need_loc(l);
  return _return_base(p_sale);
end $$;

-- ========== الحضور باللوكيشن ==========
-- المسافة بالمتر لأقرب فرع من فروع الشخص (فاضية لو الفروع لسه من غير لوكيشن)
create or replace function public._near(p_lat float8, p_lng float8) returns int
language sql stable security definer set search_path to 'public' as $$
  select min(round(12742000 * asin(sqrt(least(1, power(sin(radians(lat - p_lat)/2),2) + cos(radians(lat)) * cos(radians(p_lat)) * power(sin(radians(lng - p_lng)/2),2))))))::int
  from locations where id = any(my_locs()) and lat is not null and lng is not null
$$;

drop function if exists public.app_attend(text);
create or replace function public.app_attend(p_kind text, p_lat float8 default null, p_lng float8 default null, p_acc float8 default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare me uuid := auth.uid(); d date := (now() at time zone 'Africa/Cairo')::date; r attendance; ac float8 := case when p_acc between 0 and 1e7 then p_acc end;
begin
  if my_role() is null then raise exception 'غير مسموح'; end if;
  if p_kind is null or p_kind not in ('in','out') then raise exception 'نوع غير صحيح'; end if;
  if p_lat is null or p_lng is null then raise exception 'شغّل اللوكيشن الأول'; end if;
  if p_lat not between -90 and 90 or p_lng not between -180 and 180 then raise exception 'اللوكيشن غير صحيح'; end if;
  if p_kind = 'in' then
    insert into attendance(user_id, day, in_at, in_lat, in_lng, in_acc, in_dist) values (me, d, now(), p_lat, p_lng, ac, _near(p_lat, p_lng)) on conflict do nothing;
    select * into r from attendance where user_id = me and day = d;
  else
    r := _attend_now(me);
    if r.day is null then raise exception 'سجّل حضورك الأول'; end if;
    update attendance set out_at = greatest(now(), in_at), out_lat = p_lat, out_lng = p_lng, out_acc = ac, out_dist = _near(p_lat, p_lng)
      where user_id = me and day = r.day returning * into r;
  end if;
  return jsonb_build_object('day',r.day,'in_at',r.in_at,'out_at',r.out_at,'in_dist',r.in_dist,'out_dist',r.out_dist);
end $$;

create or replace function public.app_loc_geo_set(p_location text, p_lat float8, p_lng float8, p_radius int default 200) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare l locations; ra int := coalesce(p_radius,200);
begin
  perform need('set',2);
  if (p_lat is null) <> (p_lng is null) or p_lat not between -90 and 90 or p_lng not between -180 and 180 then raise exception 'اللوكيشن غير صحيح'; end if;
  if ra not between 10 and 10000 then raise exception 'المسافة من ١٠ لـ ١٠٠٠٠ متر'; end if;
  update locations set lat = p_lat, lng = p_lng, radius_m = ra where id = p_location returning * into l;
  if not found then raise exception 'الفرع مش موجود'; end if;
  return jsonb_build_object('location_id',l.id,'lat',l.lat,'lng',l.lng,'radius_m',l.radius_m);
end $$;

-- ========== تقفيلة اليوم ==========
create or replace function public._day_close(p_loc text, p_day date, p_names boolean) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  with r as (select p_day::timestamp at time zone 'Africa/Cairo' a, (p_day+1)::timestamp at time zone 'Africa/Cairo' b),
  s as (select x.*, coalesce(x.pay_method,'cash') pm from sales x, r where x.location_id = p_loc and x.created_at >= a and x.created_at < b),
  i as (select p.id product_id, p.name, p.size_label size, p.code, coalesce(p.category,'') category, sum(si.qty) qty, sum(si.qty*si.price) total
    from s join sale_items si on si.sale_id = s.id join products p on p.id = si.product_id group by p.id),
  rt as (select x.total, coalesce(x.pay_method, z.pay_method, 'cash') pm from r, returns x left join sales z on z.id = x.sale_id
    where x.status = 'posted' and coalesce(x.location_id, z.location_id) = p_loc and x.created_at >= a and x.created_at < b),
  e as (select * from expenses where location_id = p_loc and expense_date = p_day),
  -- الفاتورة المحذوفة حركة بيعها بتتمسح، فبنشيل حركات رجوعها كمان عشان الصافي يبقى صح
  m as (select x.*, x.created_at >= b later from r, movements x where x.location_id = p_loc and x.created_at >= a
    and not (x.kind = 'adjust' and x.ref is not null and x.ref in (select ref from movements where location_id = p_loc and kind = 'adjust' and note = 'حذف فاتورة' and created_at >= a))),
  k as (select product_id, coalesce(sum(qty) filter (where kind in ('receive','issue_in')),0) received, -coalesce(sum(qty) filter (where kind = 'issue_out'),0) issued,
      -coalesce(sum(qty) filter (where kind = 'sale'),0) sold, coalesce(sum(qty) filter (where kind = 'return'),0) returned,
      -coalesce(sum(qty) filter (where kind = 'withdrawal'),0) withdrawn, coalesce(sum(qty) filter (where kind in ('adjust','web_order')),0) adjusted, sum(qty) net
    from m where not later group by 1),
  t as (select coalesce(sum(total) filter (where pm = 'cash'),0) cash, coalesce(sum(total) filter (where pm = 'instapay'),0) insta,
      coalesce(sum(total) filter (where pm = 'vodafone'),0) voda, coalesce(sum(discount_amount),0) disc, count(*) n from s),
  rs as (select count(*) "count", coalesce(sum(total),0) total, coalesce(sum(total) filter (where pm = 'cash'),0) cash from rt),
  es as (select coalesce(sum(amount),0) v from e)
  select jsonb_build_object('location_id',p_loc,'day',p_day,'bills',t.n,
    'sold',(select coalesce(jsonb_agg(to_jsonb(i) order by qty desc, code),'[]') from i),
    'by_category',(select coalesce(jsonb_agg(to_jsonb(g) order by total desc),'[]') from (select category, sum(qty) qty, sum(total) total from i group by 1) g),
    'pay',jsonb_build_object('cash',t.cash,'instapay',t.insta,'vodafone',t.voda),'discount',t.disc,
    'returns',to_jsonb(rs),'expenses_total',es.v,'expected_cash',t.cash - rs.cash - es.v,
    'expenses',(select coalesce(jsonb_agg(jsonb_build_object('at',created_at,'tag',coalesce(tag,nullif(kind,'expense')),'details',details,'amount',amount,
      'by',case when p_names or user_id = auth.uid() then recorded_by end) order by created_at),'[]') from e),
    'stock',(select coalesce(jsonb_agg(to_jsonb(k) || jsonb_build_object('name',p.name,'size',p.size_label,'code',p.code,
        'balance',coalesce(st.qty,0) - coalesce((select sum(qty) from m where later and m.product_id = k.product_id),0)) order by p.code),'[]')
      from k join products p on p.id = k.product_id left join stock st on st.location_id = p_loc and st.product_id = k.product_id),
    'moves',(select coalesce(jsonb_agg(jsonb_build_object('at',m.created_at,'kind',m.kind,'name',p.name,'size',p.size_label,'delta',m.qty,
        'by',case when p_names or m.user_id = auth.uid() then coalesce(m.employee, nullif(trim(f.full_name),''), f.username) end) order by m.created_at, m.id),'[]')
      from m join products p on p.id = m.product_id left join profiles f on f.user_id = m.user_id where not later),
    'withdrawals_total',(select coalesce(sum(coalesce(w.total, (select sum(wi.qty*coalesce(wi.price,p.price,0)) from withdrawal_items wi join products p on p.id = wi.product_id where wi.withdrawal_id = w.id))),0)
      from withdrawals w where w.location_id = p_loc and w.wdate = p_day))
  from t, rs, es
$$;

create or replace function public.app_day_close(p_location text default null, p_date date default null) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare td date := (now() at time zone 'Africa/Cairo')::date; d date := coalesce(p_date, td); rep boolean := my_perm('rep') >= 1;
begin
  if not rep and (my_perm('sell') < 2 or p_location is null or d not between td - 1 and td) then raise exception 'غير مسموح'; end if;
  if p_location is null then
    return (select coalesce(jsonb_agg(_day_close(id, d, true) order by sort, id),'[]') from locations where id = any(my_locs()));
  end if;
  perform need_loc(p_location);
  return _day_close(p_location, d, rep);
end $$;

-- ========== تعديلات صغيرة على دوال موجودة ==========
-- لو نص الدالة مش زي المتوقع الملف كله بيقف من غير ما يغيّر حاجة
do $$ declare x record; s text; begin
  for x in select * from (values
    ('app_person_card(uuid,int,int)', 'in_dist', '''hours'',h)', '''hours'',h,''in_dist'',in_dist,''out_dist'',out_dist,''in_lat'',in_lat,''in_lng'',in_lng,''out_lat'',out_lat,''out_lng'',out_lng)'),
    ('app_person_card(uuid,int,int)', 'from (select attendance.*', 'from (select day, in_at, out_at, round(', 'from (select attendance.*, round('),
    ('site_config()', 'site_qr_url', '''gifts'',', '''site_qr_url'', (select value from app_settings where key=''site_qr_url''), ''gifts'','),
    ('app_setting_set(text,text)', 'site_qr_url', '  insert into', '  if p_key = ''site_qr_url'' and (coalesce(p_value,'''') !~ ''^https://[^[:space:]<>"''''\\]+$'' or length(p_value) > 300) then raise exception ''اللينك لازم يبدأ بـ https://''; end if;
  insert into'),
    ('app_return_add(uuid,jsonb,text,uuid)', 'for update', 'from sales where id = p_sale;', 'from sales where id = p_sale for update;'),
    ('app_return_add(uuid,jsonb,text,uuid)', '_return_due', 'update returns set total = tot', 'tot := _return_due(p_sale); update returns set total = tot'),
    -- النقط من تمن الأصناف الراجعة، لأن إجمالي المرتجع الجديد بقى بعد الخصم والقديم قبله
    ('_sale_points_sync(uuid)', 'return_items', 'select coalesce(sum(total),0) into ret from returns where', 'select coalesce(sum(coalesce((select sum(qty*price) from return_items where return_id = returns.id),total)),0) into ret from returns where')) v(f, done, a, b) loop
    s := pg_get_functiondef(('public.'||x.f)::regprocedure);
    if strpos(s, x.done) = 0 then
      if strpos(s, x.a) = 0 then raise exception 'الدالة % اتغيرت', x.f; end if;
      execute replace(s, x.a, x.b);
    end if;
  end loop;
end $$;

do $$ declare f record; begin
  for f in select oid::regprocedure p, proname n from pg_proc where pronamespace = 'public'::regnamespace and proname = any(array['_tier','_code_rule','_customer_code','_card','_near','_day_close','_return_base','_return_due','app_return_quote',
    'app_customer_level','app_customer_find','app_code_info','app_code_public','app_code_quote','app_customer_code','app_customer_card','site_my_card','site_card_public','app_site_apply_code','app_sell_pay_v4','app_attend','app_loc_geo_set','app_day_close']) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.p);
    if f.n !~ '^_' then execute format('grant execute on function %s to authenticated', f.p); end if;
    if f.n in ('app_code_public','site_card_public','app_site_apply_code') then execute format('grant execute on function %s to anon', f.p); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
