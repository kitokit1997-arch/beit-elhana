-- هدايا الطلب + مناطق الشحن بالمحافظات + شكاوى ومقترحات العملاء + آراء العملاء + أقسام الأصناف
-- إضافات بس: مفيش حذف لأي بيانات. site_place_order بتاخد p_gift اختياري، فالاستدعاء القديم يفضل شغال.
begin;

-- 1) الهدية على الطلب
alter table public.orders add column if not exists gift_product_id uuid references public.products(id);
alter table public.orders add column if not exists gift_name text;

-- 2) إعدادات الهدايا (أكواد الأصناف والحدود)
insert into public.app_settings(key, value) values
 ('site_gifts', '{"codes":["068","065","029"],"first":500,"choice":1000,"both":2000}')
on conflict (key) do nothing;

-- 3) مناطق الشحن حسب جدول شركة الشحن (إنجاد). بتتعدل بعد كده من الكاشير: مناطق الشحن
update public.app_settings set updated_at = now(), value = '{
"cairo":{"label":"القاهرة والجيزة","fee":74,"eta":"1–2 يوم عمل","sort":1,"areas":["القاهرة","الجيزة"]},
"suburbs":{"label":"ضواحي القاهرة والجيزة","fee":81,"eta":"1–2 يوم عمل","sort":2,"areas":["مدينتي","الشروق","العبور","بدر","المستقبل","الحوامدية","البدرشين","الصف","العياط","أطفيح"]},
"alex":{"label":"الإسكندرية","fee":92,"eta":"2–3 أيام عمل","sort":3,"areas":["الإسكندرية"]},
"canal":{"label":"محافظات القناة","fee":99,"eta":"2–3 أيام عمل","sort":4,"areas":["الإسماعيلية","بورسعيد","السويس"]},
"delta":{"label":"محافظات الدلتا","fee":106,"eta":"2–3 أيام عمل","sort":5,"areas":["القليوبية","المنوفية","الغربية","الشرقية","الدقهلية","كفر الشيخ","دمياط","البحيرة"]},
"upper":{"label":"محافظات شمال الصعيد","fee":123,"eta":"3–5 أيام عمل","sort":6,"areas":["الفيوم","بني سويف","المنيا","أسيوط","سوهاج"]},
"south":{"label":"محافظات جنوب الصعيد","fee":147,"eta":"3–5 أيام عمل","sort":7,"areas":["قنا","الأقصر","أسوان"]},
"borders":{"label":"المحافظات الحدودية","fee":164,"eta":"5–7 أيام عمل","sort":8,"areas":["الوادي الجديد","مرسى مطروح","الساحل الشمالي","البحر الأحمر"]},
"sinai":{"label":"جنوب سيناء","fee":196,"eta":"5–7 أيام عمل","sort":9,"areas":["شرم الشيخ","دهب","طور سيناء"]}
}' where key = 'site_shipping_zones';

-- سعر الشحن بكود المنطقة أو باسم المكان، و null لو المكان مش في الجدول
create or replace function public.site_zone_fee(p_zone text) returns numeric
language sql stable security definer set search_path to 'public' as $$
  select (e.value->>'fee')::numeric
    from app_settings s, jsonb_each(s.value::jsonb) e
   where s.key = 'site_shipping_zones'
     and (e.key = trim(p_zone) or coalesce(e.value->'areas','[]'::jsonb) ? trim(p_zone))
   order by (e.key = trim(p_zone)) desc limit 1
$$;
revoke all on function public.site_zone_fee(text) from public, anon, authenticated;

create or replace function public.site_shipping(p_zone text) returns numeric
language sql stable security definer set search_path to 'public' as $$
  select coalesce(site_zone_fee(p_zone), (select nullif(value,'')::numeric from app_settings where key='site_shipping_default'), 0)
$$;

create or replace function public.site_config() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'shipping', coalesce((select value::jsonb from app_settings where key='site_shipping_zones'),'{}'::jsonb),
    'tiers', coalesce((select value::jsonb from app_settings where key='site_cashback_tiers'),'[]'::jsonb),
    'min_redeem', coalesce((select nullif(value,'')::numeric from app_settings where key='site_cashback_min_redeem'),25),
    'max_share', coalesce((select nullif(value,'')::numeric from app_settings where key='site_cashback_max_share'),0.2),
    'gifts', (select value::jsonb from app_settings where key='site_gifts')
  )
$$;

-- 4) تسجيل الطلب: الهدية والتوصيل المجاني بيتحسبوا هنا من إجمالي المنتجات، مش من المتصفح
drop function public.site_place_order(jsonb,text,text,text,text,text,text,numeric,uuid);
create function public.site_place_order(p_items jsonb, p_name text, p_phone text, p_email text default null, p_zone text default null, p_address text default null, p_note text default null, p_cashback_used numeric default 0, p_request uuid default null, p_gift text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare
  it jsonb; pid uuid; q int; pr numeric; pname text; psize text; pcode text; pact boolean;
  sub numeric := 0; gsub numeric := 0; ship numeric := 0; cb numeric := 0; tot numeric := 0;
  oid uuid := gen_random_uuid(); ono bigint; cust uuid; bal numeric;
  ph text := site_phone_norm(p_phone); zone text := nullif(trim(coalesce(p_zone,'')),'');
  g text := nullif(trim(coalesce(p_gift,'')),''); gc jsonb; gid uuid; gname text;
  found_order orders;
begin
  if jsonb_array_length(coalesce(p_items,'[]'::jsonb)) = 0 then raise exception 'السلة فاضية'; end if;
  if length(coalesce(trim(p_name),'')) < 2 then raise exception 'الاسم مطلوب'; end if;
  if ph !~ '^01[0125][0-9]{8}$' then raise exception 'رقم الموبايل غير صحيح'; end if;
  if length(coalesce(trim(p_address),'')) < 8 then raise exception 'العنوان مطلوب بالتفصيل'; end if;
  if zone is null then raise exception 'اختار المنطقة'; end if;

  if p_request is not null then
    perform pg_advisory_xact_lock(hashtext(p_request::text));
    select * into found_order from orders where request_id = p_request;
    if found then
      return jsonb_build_object('order_id',found_order.id,'order_no',found_order.order_no,'subtotal',found_order.subtotal,'shipping',found_order.shipping,'cashback_used',found_order.cashback_used,'total',found_order.total,'status',found_order.status,'gift',found_order.gift_name);
    end if;
  end if;

  ship := site_zone_fee(zone);
  if ship is null then raise exception 'منطقة التوصيل مش موجودة، اختارها تاني'; end if;

  cust := auth.uid();
  if cust is not null then
    insert into customers(user_id, name, phone, email, governorate, address)
    values (cust, trim(p_name), ph, nullif(trim(coalesce(p_email,'')),''), zone, trim(p_address))
    on conflict (user_id) do update set name = excluded.name, phone = excluded.phone, email = coalesce(excluded.email, customers.email), governorate = excluded.governorate, address = excluded.address, updated_at = now();
  end if;

  insert into orders(id, customer_id, name, phone, email, governorate, address, note, status, request_id, placed_at)
  values (oid, cust, trim(p_name), ph, nullif(trim(coalesce(p_email,'')),''), zone, trim(p_address), nullif(trim(coalesce(p_note,'')),''), 'new', p_request, now())
  returning order_no into ono;

  for it in select * from jsonb_array_elements(p_items) loop
    pid := nullif(coalesce(it->>'product_id',''),'')::uuid;
    if pid is null then
      select id into pid from products where code = (it->>'code');
    end if;
    q := coalesce((it->>'qty')::int,0);
    if pid is null then raise exception 'منتج غير معروف'; end if;
    if q <= 0 then raise exception 'كمية غير صحيحة'; end if;
    select code, name, size_label, price, active into pcode, pname, psize, pr, pact from products where id = pid;
    if pcode is null or not coalesce(pact,false) then raise exception 'المنتج غير متاح'; end if;
    if not site_stock_ok(pid, q) then raise exception 'الكمية المطلوبة من % غير متاحة', pname; end if;
    pr := coalesce(pr,0);
    insert into order_items(order_id, product_id, code, name, size_label, qty, unit_price, line_total)
    values (oid, pid, pcode, pname, psize, q, pr, pr*q);
    sub := sub + pr*q;
    -- العروض والباكدجات مش بتتحسب في حد الهدية
    if not exists(select 1 from bundles where product_id = pid) then gsub := gsub + pr*q; end if;
  end loop;

  -- 500: هدية · 1000: هدية أو توصيل مجاني · 2000: الاتنين (من غير العروض)
  select value::jsonb into gc from app_settings where key = 'site_gifts';
  if gc is null or gsub < (gc->>'first')::numeric then
    g := null;
  elsif gsub >= (gc->>'both')::numeric then
    ship := 0;
    if g = 'ship' then g := null; end if;
  elsif g = 'ship' then
    if gsub >= (gc->>'choice')::numeric then ship := 0; end if;
    g := null;
  end if;
  if g is not null then
    if not (gc->'codes') ? g then raise exception 'الهدية دي مش متاحة'; end if;
    select id, name||coalesce(' '||size_label,'') into gid, gname from products where code = g and active;
    if gid is null or not site_stock_ok(gid, 1 + coalesce((select qty from order_items where order_id = oid and product_id = gid),0)) then
      raise exception 'الهدية خلصت من المخزن، اختار هدية تانية';
    end if;
  end if;

  if cust is not null and coalesce(p_cashback_used,0) > 0 then
    select cashback_balance into bal from customers where user_id = cust;
    cb := least(greatest(coalesce(p_cashback_used,0),0), coalesce(bal,0));
    cb := least(cb, round((sub+ship)*0.2,2));
    if cb > 0 then
      insert into cashback_ledger(customer_id, order_id, kind, amount, points, balance_after, note)
      values (cust, oid, 'redeem', -cb, 0, coalesce(bal,0)-cb, 'استخدام كاش باك - طلب #'||ono);
      update customers set cashback_balance = coalesce(bal,0)-cb, updated_at=now() where user_id = cust;
    end if;
  end if;

  tot := round(sub + ship - cb, 2);
  update orders set subtotal = sub, shipping = ship, cashback_used = cb, total = tot, gift_product_id = gid, gift_name = gname where id = oid;
  perform _notify('site_order','طلب موقع جديد #'||ono, trim(p_name)||' · '||tot||' ج.م', oid, 'main', 'الموقع', 'manager', null);
  return jsonb_build_object('order_id',oid,'order_no',ono,'subtotal',sub,'shipping',ship,'cashback_used',cb,'total',tot,'status','new','gift',gname);
end $function$;
revoke all on function public.site_place_order(jsonb,text,text,text,text,text,text,numeric,uuid,text) from public;
grant execute on function public.site_place_order(jsonb,text,text,text,text,text,text,numeric,uuid,text) to anon, authenticated;

-- 5) التسليم بيخصم الهدية من المخزن. الباقي زي ما هو بالحرف
create or replace function public.pos_order_deliver(p_order uuid)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare o orders; it record; comp record; sid uuid := gen_random_uuid();
        rate numeric; earn numeric; pts numeric; bal numeric;
begin
  if my_role() is null then raise exception 'غير مسموح'; end if;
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
end $function$;

-- 6) شكاوى ومقترحات العملاء: الكتابة بالدالة بس، والقراية للمدير بس
create table public.site_feedback(
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text, phone text,
  message text not null check (length(message) between 5 and 1500),
  status text not null default 'new' check (status in ('new','done')),
  done_at timestamptz, done_by uuid
);
create index site_feedback_created on public.site_feedback(created_at desc);
create index site_feedback_user on public.site_feedback(user_id, created_at);
alter table public.site_feedback enable row level security;
revoke all on public.site_feedback from anon, authenticated;
grant select on public.site_feedback to authenticated;
create policy site_feedback_mgr on public.site_feedback for select to authenticated using (my_role() = 'manager');

create function public.site_send_feedback(p_message text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare uid uuid := auth.uid(); m text := trim(coalesce(p_message,'')); c customers;
begin
  if uid is null then raise exception 'لازم تسجيل دخول'; end if;
  if length(m) < 5 then raise exception 'اكتب رسالتك الأول'; end if;
  if length(m) > 1500 then raise exception 'الرسالة طويلة، اختصرها شوية'; end if;
  if (select count(*) from site_feedback where user_id = uid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'وصلنا منك رسائل كتير النهارده، جرّب بكرة أو كلّمنا';
  end if;
  select * into c from customers where user_id = uid;
  insert into site_feedback(user_id, name, phone, message) values (uid, c.name, c.phone, m);
end $$;
revoke all on function public.site_send_feedback(text) from public, anon;
grant execute on function public.site_send_feedback(text) to authenticated;

create function public.pos_feedback_done(p_id uuid, p_done boolean default true) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if my_role() is distinct from 'manager' then raise exception 'غير مسموح'; end if;
  update site_feedback set status = case when p_done then 'done' else 'new' end,
    done_at = case when p_done then now() end, done_by = case when p_done then auth.uid() end where id = p_id;
  if not found then raise exception 'الرسالة مش موجودة'; end if;
end $$;
revoke all on function public.pos_feedback_done(uuid,boolean) from public, anon;
grant execute on function public.pos_feedback_done(uuid,boolean) to authenticated;

-- 7) آراء العملاء الحقيقية: المدير بيضيفها من الكاشير، والموقع بيقرا الظاهر بس
create table public.site_reviews(
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  product_id uuid references public.products(id) on delete set null,
  name text check (length(name) <= 80),
  body text check (length(body) <= 1000),
  image text check (image ~ '^https://' and length(image) <= 500),
  link text check (link ~* '^https?://' and length(link) <= 500),
  stars int check (stars between 1 and 5),
  active boolean not null default true,
  created_by uuid,
  check (body is not null or image is not null)
);
create index site_reviews_list on public.site_reviews(active, created_at desc);
alter table public.site_reviews enable row level security;
revoke all on public.site_reviews from anon, authenticated;
grant select (id, created_at, product_id, name, body, image, link, stars, active) on public.site_reviews to anon, authenticated;
create policy site_reviews_public on public.site_reviews for select to anon, authenticated using (active);
create policy site_reviews_mgr on public.site_reviews for select to authenticated using (my_role() = 'manager');

create function public.pos_review_save(p_id uuid, p_product uuid, p_name text, p_body text, p_image text, p_link text, p_stars int, p_active boolean default true)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare rid uuid := p_id; b text := nullif(trim(coalesce(p_body,'')),''); i text := nullif(trim(coalesce(p_image,'')),''); l text := nullif(trim(coalesce(p_link,'')),'');
begin
  if my_role() is distinct from 'manager' then raise exception 'غير مسموح'; end if;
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
create function public.pos_review_delete(p_id uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if my_role() is distinct from 'manager' then raise exception 'غير مسموح'; end if;
  delete from site_reviews where id = p_id;
end $$;
revoke all on function public.pos_review_save(uuid,uuid,text,text,text,text,int,boolean) from public, anon;
revoke all on function public.pos_review_delete(uuid) from public, anon;
grant execute on function public.pos_review_save(uuid,uuid,text,text,text,text,int,boolean) to authenticated;
grant execute on function public.pos_review_delete(uuid) to authenticated;

-- صور التعليقات: مدير الكاشير يقدر يرفع في فولدر reviews بس
create policy site_media_reviews_write on storage.objects for insert to authenticated
  with check (bucket_id = 'site-media' and (storage.foldername(name))[1] = 'reviews' and my_role() = 'manager');

-- 8) أقسام الأصناف في الكاشير = أقسام الموقع الـ11. العروض زي ما هي
update public.products p set category = m.cat from (values
 ('زيت الزيتون', array['002','003','005','006','007']),
 ('أساسيات المطبخ والخل', array['001','008','009','010','011','012','013','014','015','016']),
 ('عسل الهنا ومنتجات الخلية', array['025','026','027','028','029','030','031','032','033','034','035','036','037']),
 ('سناكس الهنا: التمور والمكسرات', array['038','039','040','041','042','043','044','045','046','047','048','049']),
 ('الدقيق والشوفان والتلبينة', array['061','062','063','064','065','066']),
 ('أعشاب الهنا', array['068','069','070','071','074','075']),
 ('حلا الهنا: المحليات والكاكاو', array['076','077','078','079']),
 ('توابل الهنا والأملاح', array['080','081','082','083','084','085','086','087','088','089','090','091','092']),
 ('عناية الهنا والزيوت الطبيعية', array['072','073','093','094','095','096','097'])
) m(cat, codes) where p.code = any(m.codes) and p.category is distinct from m.cat;

commit;
