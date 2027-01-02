begin;
set local lock_timeout='5s';
-- Exact physical demand: direct units, bundle parts, and all gifts are checked together.
create function public._sale_stock_assert(p_location text,p_items jsonb,p_gifts jsonb) returns void language plpgsql stable security definer set search_path=public as $$declare x record;begin
 if my_role() is null then raise exception 'غير مسموح';end if;perform need_loc(p_location);
 if exists(select 1 from _items(p_items) i join bundles b on b.product_id=i.product_id where not exists(select 1 from bundle_items where bundle_id=i.product_id)) then raise exception 'عرض بدون مكونات';end if;
 for x in with sold as(select * from _items(p_items)),physical as(
  select i.product_id,i.qty::bigint qty from sold i where not exists(select 1 from bundles where product_id=i.product_id)
  union all select b.product_id,i.qty::bigint*b.qty from sold i join bundle_items b on b.bundle_id=i.product_id
  union all select product_id,qty::bigint from _items(coalesce(p_gifts,'[]'))),demand as(select product_id,sum(qty) qty from physical group by product_id)
  select d.*,p.name,p.active,s.qty available from demand d join products p on p.id=d.product_id left join stock s on s.product_id=d.product_id and s.location_id=p_location order by d.product_id loop
  if not x.active then raise exception 'صنف غير متاح: %',x.name;end if;
  if x.available is null then raise exception 'الرصيد غير مسجل: %',x.name;end if;
  if x.qty>x.available then raise exception 'الكمية غير كافية: % (المتاح %، المطلوب مع العروض والهدايا %)',x.name,x.available,x.qty;end if;
 end loop;
end$$;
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
CREATE OR REPLACE FUNCTION public.app_online_order_create(p jsonb, p_items jsonb, p_gifts jsonb, p_assignee uuid, p_request uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o orders;cfg fulfillment_config;x record;v products;t uuid;ph text:=site_phone_norm(p->>'phone');alt text:=nullif(site_phone_norm(p->>'phone_alt'),'');
 cust uuid;ship numeric:=(p->>'shipping')::numeric;cd text:=nullif(upper(trim(coalesce(p->>'code',''))),'');rule jsonb;offer jsonb;cm numeric;disc numeric:=coalesce((p->>'discount')::numeric,0);sub numeric:=0;ch text:=p->>'channel';loc text;
begin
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
CREATE OR REPLACE FUNCTION public.app_branch_offer_quote(p_location text, p_items jsonb, p_channel text DEFAULT 'branch'::text, p_campaign uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$begin
 if greatest(my_perm('sell'),my_perm('ord'))<2 then raise exception 'غير مسموح';end if;perform need_loc(p_location);
 return jsonb_build_object('offers',_branch_offers(p_location,p_items,p_channel),'selected',_branch_offer_pick(p_location,p_items,p_channel,p_campaign),'now',now(),'catalog',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'starts_at',c.starts_at,'ends_at',c.ends_at,'created_at',c.created_at,'discount_kind',c.discount_kind,'discount_value',c.discount_value,'min_qty',c.min_qty,'product_ids',c.product_ids,'gift_product_id',c.gift_product_id,'gift_qty',c.gift_qty) order by c.created_at,c.id),'[]') from branch_campaigns c where c.location_id=p_location and c.active and c.starts_at<=now() and c.ends_at>now() and p_channel=any(c.channels) and (c.discount_kind<>'gift' or exists(select 1 from products gp where gp.id=c.gift_product_id and gp.active))));
end$function$
;
revoke all on function _sale_stock_assert(text,jsonb,jsonb) from public,anon,authenticated;
revoke all on function app_sell_pay(text,jsonb,uuid,text,numeric,text),app_online_order_create(jsonb,jsonb,jsonb,uuid,uuid),app_branch_offer_quote(text,jsonb,text,uuid) from public,anon;
grant execute on function app_sell_pay(text,jsonb,uuid,text,numeric,text),app_online_order_create(jsonb,jsonb,jsonb,uuid,uuid),app_branch_offer_quote(text,jsonb,text,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
