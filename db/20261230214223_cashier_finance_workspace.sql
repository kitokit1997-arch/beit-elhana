begin;
set local lock_timeout='5s';
-- Preserve existing issue authority once. An explicit new permission (including zero) is never overridden.
update public.jobs set perms=jsonb_set(coalesce(perms,'{}'),'{dispatch_plan}',to_jsonb(least(coalesce((perms->>'move_issue')::int,0),2)))
 where not coalesce(perms,'{}')?'dispatch_plan' and coalesce((perms->>'move_issue')::int,0)>0;
update public.profiles set perms=jsonb_set(perms,'{dispatch_plan}',to_jsonb(least(coalesce((perms->>'move_issue')::int,0),2)))
 where perms is not null and not perms?'dispatch_plan' and coalesce((perms->>'move_issue')::int,0)>0;

-- Allocate the paid merchandise amount exactly to cents. One line carries the rounding remainder.
create function public._finance_lines(p_sale uuid,p_target numeric default null) returns table(product_id uuid,qty integer,gross numeric,net numeric)
language sql stable security definer set search_path=public as $$
 with x as(select i.product_id,i.qty,(i.qty*i.price)::numeric gross,
  coalesce(p_target,greatest(s.total-coalesce(o.shipping,0),0)) target
  from sale_items i join sales s on s.id=i.sale_id left join orders o on o.sale_id=s.id where i.sale_id=p_sale),
 y as(select *,sum(gross) over() g,row_number() over(order by product_id) rn from x),
 z as(select *,case when g>0 then floor(target*100*gross/g)/100 else 0 end part from y)
 select product_id,qty,gross,part+case when rn=1 then target-sum(part) over() else 0 end from z
$$;
revoke all on function public._finance_lines(uuid,numeric) from public,anon,authenticated;

create function public.app_finance_period(p_from date,p_to date,p_location text default null) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
 perform need('rep',1);
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then raise exception 'اختر يومًا أو شهرًا أو فترة لا تزيد عن سنة';end if;
 if p_location is not null then perform need_loc(p_location);end if;
 return (with bounds as(select p_from::timestamp at time zone 'Africa/Cairo' a,(p_to+1)::timestamp at time zone 'Africa/Cairo' b),
 all_s as(select s.*,coalesce(o.shipping,0) shipping,coalesce(o.cashback_used,0) redeemed,
  coalesce(o.channel,case when s.channel='website' then 'site' else s.channel end) source,
  coalesce(c.name,o.name) customer_name,coalesce(c.phone,o.phone) customer_phone,
  o.order_no,coalesce((select sum(qty*price) from sale_items where sale_id=s.id),s.subtotal,s.total) item_gross
 from sales s left join orders o on o.sale_id=s.id left join customers c on c.user_id=s.customer_id
 where can_loc(s.location_id) and (p_location is null or s.location_id=p_location)),
 s as(select x.* from all_s x,bounds where voided_at is null and created_at>=a and created_at<b),
 r as(select r.*,s.source,s.employee seller, s.user_id seller_id,
  case when s.total>0 then round(r.total*greatest(s.total-s.shipping,0)/s.total,2) else 0 end merchandise_refund
 from returns r join all_s s on s.id=r.sale_id,bounds where s.voided_at is null and r.status='posted' and r.created_at>=a and r.created_at<b),
 v as(select x.* from all_s x,bounds where voided_at>=a and voided_at<b),
 exp as(select x.* from expenses x where expense_date between p_from and p_to and can_loc(location_id) and (p_location is null or location_id=p_location)),
 wd as(select w.*,coalesce(w.total,(select sum(i.qty*coalesce(i.price,p.price,0)) from withdrawal_items i join products p on p.id=i.product_id where i.withdrawal_id=w.id),0) value from withdrawals w
 where wdate between p_from and p_to and can_loc(location_id) and (p_location is null or location_id=p_location)),
 mov as(select m.*,p.code,p.name product_name,p.size_label from movements m join products p on p.id=m.product_id,bounds where m.created_at>=a and m.created_at<b and can_loc(m.location_id) and (p_location is null or m.location_id=p_location)),
 pending as(select * from orders,bounds where placed_at>=a and placed_at<b and status in('new','confirmed') and sale_id is null and can_loc(source_location) and (p_location is null or source_location=p_location)),
 li as(select s.id sale_id,s.location_id,s.user_id,s.source,l.* from s cross join lateral _finance_lines(s.id) l),
 ri0 as(select r.id return_id,r.sale_id,r.location_id,r.source,i.product_id,i.qty,(i.qty*i.price)::numeric gross,r.merchandise_refund target,
  sum(i.qty*i.price) over(partition by r.id) g,row_number() over(partition by r.id order by i.product_id) rn from r join return_items i on i.return_id=r.id),
 ri1 as(select *,case when g>0 then floor(target*100*gross/g)/100 else 0 end part from ri0),
 ri as(select *,part+case when rn=1 then target-sum(part) over(partition by return_id) else 0 end net from ri1),
 prod0 as(select product_id,sum(qty) sold_qty,0::bigint returned_qty,sum(gross) gross,sum(net) revenue,0::numeric refund from li group by product_id
 union all select product_id,0,sum(qty),0,0,sum(net) from ri group by product_id),
 prod as(select x.product_id,p.code,p.name,p.size_label,p.category,sum(sold_qty) sold_qty,sum(returned_qty) returned_qty,sum(sold_qty-returned_qty) net_qty,
 sum(gross) gross,sum(revenue) sales_revenue,sum(refund) refunds,sum(revenue-refund) net_revenue from prod0 x join products p on p.id=x.product_id group by x.product_id,p.code,p.name,p.size_label,p.category),
 daily as(select dy::date as day,
 (select count(*) from s where (created_at at time zone 'Africa/Cairo')::date=dy::date) bills,
 (select coalesce(sum(total),0) from s where (created_at at time zone 'Africa/Cairo')::date=dy::date) sales,
 (select coalesce(sum(total),0) from r where (created_at at time zone 'Africa/Cairo')::date=dy::date) returns,
 (select coalesce(sum(amount),0) from exp where expense_date=dy::date) expenses from generate_series(p_from::timestamp,p_to::timestamp,interval '1 day') dy),
 dims as(select 'branch' kind,location_id key,count(*) bills,sum(total) sales,0::numeric refunds from s group by location_id
 union all select 'branch',location_id,0,0,sum(total) from r group by location_id
 union all select 'channel',source,count(*),sum(total),0 from s group by source
 union all select 'channel',source,0,0,sum(total) from r group by source
 union all select 'seller',coalesce(user_id::text,employee,'غير مسجل'),count(*),sum(total),0 from s group by coalesce(user_id::text,employee,'غير مسجل')
 union all select 'seller',coalesce(seller_id::text,seller,'غير مسجل'),0,0,sum(total) from r group by coalesce(seller_id::text,seller,'غير مسجل')
 union all select 'payment',coalesce(pay_method,'غير مسجل'),count(*),sum(total),0 from s group by coalesce(pay_method,'غير مسجل')
 union all select 'payment',coalesce(pay_method,'غير مسجل'),0,0,sum(total) from r group by coalesce(pay_method,'غير مسجل')),
 dim as(select kind,key,sum(bills) bills,sum(sales) sales,sum(refunds) refunds,sum(sales-refunds) net from dims group by kind,key),
 totals as(select
 (select count(*) from s) invoices,(select coalesce(sum(total),0) from s) sales,
 (select coalesce(sum(item_gross),0) from s) gross_merchandise,(select coalesce(sum(discount_amount),0) from s) discount,
 (select coalesce(sum(redeemed),0) from s) cashback_used,(select coalesce(sum(shipping),0) from s) shipping,
 (select count(*) from r) return_count,(select coalesce(sum(total),0) from r) returns,
 (select coalesce(sum(total-merchandise_refund),0) from r) shipping_refund,
 (select coalesce(sum(amount),0) from exp) expenses,(select coalesce(sum(value),0) from wd) product_withdrawals,
 (select coalesce(sum(qty),0) from li) sold_qty,(select coalesce(sum(qty),0) from ri) returned_qty,
 (select count(*) from v) void_count),
 previous as(select coalesce(sum(total),0) sales,count(*) invoices from all_s where voided_at is null and created_at>=(p_from-(p_to-p_from+1))::timestamp at time zone 'Africa/Cairo' and created_at<p_from::timestamp at time zone 'Africa/Cairo'),
 prev_ret as(select coalesce(sum(rr.total),0) returns from returns rr join all_s ss on ss.id=rr.sale_id where ss.voided_at is null and rr.status='posted' and rr.created_at>=(p_from-(p_to-p_from+1))::timestamp at time zone 'Africa/Cairo' and rr.created_at<p_from::timestamp at time zone 'Africa/Cairo'),
 events as(select created_at as at,'sale' kind,id ref,employee actor,location_id,total amount,'فاتورة بيع' title from s
 union all select created_at,'return',id,employee,location_id,-total,'مرتجع على فاتورة' from r
 union all select voided_at,'void',id,(select full_name from profiles where user_id=voided_by),location_id,total,'إلغاء فاتورة: '||coalesce(void_reason,'') from v
 union all select expense_date::timestamp at time zone 'Africa/Cairo','expense',id,recorded_by,location_id,-amount,coalesce(details,'مصروف') from exp
 union all select created_at,'withdrawal',id,recorded_by,location_id,value,'سحب منتجات: '||coalesce(note,'') from wd)
 select jsonb_build_object('from',p_from,'to',p_to,'location',p_location,'generated_at',now(),
 'totals',(select to_jsonb(t)||jsonb_build_object('net_sales',sales-returns,'merchandise_net',sales-shipping-returns+shipping_refund,'sales_less_expenses',sales-returns-expenses,'invoice_reconciliation',(select coalesce(sum(item_gross-discount_amount+shipping-redeemed-total),0) from s),'unallocated_merchandise',sales-shipping-returns+shipping_refund-(select coalesce(sum(net_revenue),0) from prod),'average_invoice',case when invoices>0 then round(sales/invoices,2) else 0 end) from totals t),
 'previous',(select jsonb_build_object('from',p_from-(p_to-p_from+1),'to',p_from-1,'sales',sales,'returns',returns,'net_sales',sales-returns,'invoices',invoices) from previous,prev_ret),
 'sales',(select coalesce(jsonb_agg(to_jsonb(s)||jsonb_build_object('items',(select jsonb_agg(jsonb_build_object('product_id',product_id,'qty',qty,'gross',gross,'net',net)) from li where sale_id=s.id)) order by created_at desc,id),'[]') from s),
 'returns',(select coalesce(jsonb_agg(to_jsonb(r) order by created_at desc,id),'[]') from r),
 'voids',(select coalesce(jsonb_agg(to_jsonb(v) order by voided_at desc,id),'[]') from v),
 'expenses',(select coalesce(jsonb_agg(to_jsonb(exp) order by expense_date desc,created_at desc),'[]') from exp),
 'withdrawals',(select coalesce(jsonb_agg(to_jsonb(wd) order by wdate desc,created_at desc),'[]') from wd),
 'movements',(select coalesce(jsonb_agg(to_jsonb(mov) order by created_at desc,id),'[]') from mov),
 'pending_orders',(select coalesce(jsonb_agg(to_jsonb(pending)-'a'-'b' order by placed_at desc),'[]') from pending),
 'products',(select coalesce(jsonb_agg(to_jsonb(prod) order by net_revenue desc,product_id),'[]') from prod),
 'days',(select jsonb_agg(to_jsonb(daily)||jsonb_build_object('net_sales',sales-returns) order by day) from daily),
 'dimensions',(select coalesce(jsonb_agg(to_jsonb(dim) order by kind,net desc,key),'[]') from dim),
 'events',(select coalesce(jsonb_agg(to_jsonb(events) order by at desc,ref),'[]') from events),
 'idle_products',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'code',p.code,'name',p.name,'size_label',p.size_label,'qty',z.qty) order by z.qty desc,p.code),'[]') from products p join
 (select product_id,sum(qty) qty from stock where can_loc(location_id) and (p_location is null or location_id=p_location) group by product_id having sum(qty)>0) z on z.product_id=p.id where p.active and not exists(select 1 from sale_items i join all_s s on s.id=i.sale_id,bounds where i.product_id=p.id and s.voided_at is null and s.created_at>=a and s.created_at<b) and not exists(select 1 from sale_item_parts sp join sale_items i on i.sale_id=sp.sale_id and i.product_id=sp.bundle_id join all_s s on s.id=i.sale_id,bounds where sp.product_id=p.id and s.voided_at is null and s.created_at>=a and s.created_at<b)))
 );
end$$;
revoke all on function public.app_finance_period(date,date,text) from public,anon;
grant execute on function public.app_finance_period(date,date,text) to authenticated;
create or replace function public.app_online_order_create(p jsonb,p_items jsonb,p_gifts jsonb,p_assignee uuid,p_request uuid) returns uuid
language plpgsql security definer set search_path=public as $$
declare o orders;cfg fulfillment_config;x record;v products;t uuid;ph text:=site_phone_norm(p->>'phone');alt text:=nullif(site_phone_norm(p->>'phone_alt'),'');
 cust uuid;ship numeric:=(p->>'shipping')::numeric;cd text:=nullif(upper(trim(coalesce(p->>'code',''))),'');rule jsonb;cm numeric;disc numeric:=coalesce((p->>'discount')::numeric,0);sub numeric:=0;ch text:=p->>'channel';loc text;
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
 t:=_wf_order_task(o.id,p_assignee);
 return o.id;
end$$;


create function public.app_order_customer_find(p_query text) returns jsonb
language plpgsql stable security definer set search_path=public as $$declare c customers;ph text:=site_phone_norm(p_query);begin
 perform need('ord',2);
 if length(trim(coalesce(p_query,'')))<4 then raise exception 'اكتب تليفون العميل أو كوده';end if;
 select * into c from customers where phone in(ph,'2'||ph) or code=upper(trim(p_query)) limit 1;
 if not found then return jsonb_build_object('found',false);end if;
 return jsonb_build_object('found',true,'user_id',c.user_id,'name',c.name,'phone',c.phone,'code',c.code,'governorate',c.governorate,'address',c.address);
end$$;
revoke all on function public.app_order_customer_find(text) from public,anon;
grant execute on function public.app_order_customer_find(text) to authenticated;

notify pgrst,'reload schema';
commit;
