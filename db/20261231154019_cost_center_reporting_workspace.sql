begin;
set local lock_timeout='5s';
create function _ops_center_match(p_sale uuid,p_center text,p_source text default null) returns boolean language sql stable security definer set search_path=public as $$select (p_center='all' or (p_center='branch' and not _ops_online(p_sale)) or (p_center='online' and _ops_online(p_sale))) and (p_source is null or _ops_channel(p_sale)=p_source)$$;
create or replace function public._branch_sales_day(p_location text,p_day date) returns jsonb language sql stable security definer set search_path=public as $$
 with s as(select s.id,s.total,coalesce(o.shipping,0) shipping,coalesce((select sum(qty*price) from sale_items where sale_id=s.id),s.subtotal,s.total) gross from posted_sales s left join orders o on o.sale_id=s.id where not _ops_online(s.id) and s.location_id=p_location and s.created_at>=p_day::timestamp at time zone 'Africa/Cairo' and s.created_at<(p_day+1)::timestamp at time zone 'Africa/Cairo'),
 r as(select r.total,case when s.total>0 then round(r.total*greatest(s.total-coalesce(o.shipping,0),0)/s.total,2) else 0 end merch from returns r join posted_sales s on s.id=r.sale_id left join orders o on o.sale_id=s.id where not _ops_online(s.id) and r.status='posted' and r.location_id=p_location and r.created_at>=p_day::timestamp at time zone 'Africa/Cairo' and r.created_at<(p_day+1)::timestamp at time zone 'Africa/Cairo')
 select jsonb_build_object('net_total',(select coalesce(sum(total),0) from s)-(select coalesce(sum(total),0) from r),'net_merch',(select coalesce(sum(total-shipping),0) from s)-(select coalesce(sum(merch),0) from r),'gross_merch',(select coalesce(sum(gross),0) from s))
$$;
create or replace function public.app_branch_charge(p jsonb,p_request uuid) returns uuid language plpgsql security definer set search_path=public as $$declare rid uuid;loc text:=p->>'location_id';amount numeric:=(p->>'amount')::numeric;a date:=(p->>'period_from')::date;b date:=(p->>'period_to')::date;cat text:=p->>'category';md text:=coalesce(p->>'mode','additional');cc text:=coalesce(p->>'cost_center','branch');channel text:=nullif(p->>'source_channel','');tid uuid:=nullif(p->>'task_id','')::uuid;eid uuid:=nullif(p->>'expense_id','')::uuid;begin
 perform need('branch_fin',2);perform need_loc(loc);if p_request is null then raise exception 'رقم العملية ناقص';end if;perform pg_advisory_xact_lock(hashtext(p_request::text));select id into rid from branch_charges where request_id=p_request;if found then if not exists(select 1 from branch_charges where id=rid and created_by=auth.uid() and location_id=loc) then raise exception 'رقم العملية مستخدم';end if;return rid;end if;
 if amount is null or abs(amount)>1000000000 or amount<>round(amount,2) or a is null or b is null or length(trim(coalesce(p->>'note','')))<3 then raise exception 'راجع المبلغ والفترة واكتب البيان';end if;
 if cc not in('branch','online','warehouse') or (channel is not null and (cc<>'online' or channel not in('site','whatsapp','facebook'))) or (md='settlement' and cc<>'branch') then raise exception 'راجع جهة تحميل المصروف؛ التسويات التعاقدية تخص الفرع';end if;
 if md='settlement' then
  perform pg_advisory_xact_lock(hashtext('branch-settlement:'||loc||cat));
  if exists(select 1 from branch_charges where location_id=loc and category=cat and mode='settlement' and status='posted' and period_from<=b and period_to>=a) then raise exception 'توجد تسوية لنفس البند والفترة؛ ألغ القديمة أولًا';end if;
 end if;
 if tid is not null and not exists(select 1 from fulfillment_tasks where id=tid and kind='transfer' and to_location=loc) then raise exception 'تكليف الصرف ليس لهذا الفرع';end if;
 if eid is not null and exists(select 1 from cost_receipts where freight_expense_id=eid) then raise exception 'مصروف النقل داخل تكلفة الشحنة بالفعل';end if;
 if eid is not null then perform 1 from expenses where id=eid for update;end if;
 if eid is not null and exists(select 1 from branch_allocations where expense_id=eid and status='posted') then raise exception 'المصروف موزع بالفعل';end if;
 if eid is not null and not exists(select 1 from expenses e where e.id=eid and e.location_id=loc and e.amount=(p->>'amount')::numeric) then raise exception 'المصروف الأصلي لا يطابق الفرع أو المبلغ';end if;
 insert into branch_charges(location_id,category,amount,period_from,period_to,mode,task_id,trip_id,expense_id,campaign_id,note,created_by,request_id,cost_center,source_channel)
 values(loc,cat,amount,a,b,md,tid,nullif(p->>'trip_id','')::uuid,eid,nullif(p->>'campaign_id','')::uuid,left(p->>'note',1000),auth.uid(),p_request,cc,channel) returning id into rid;
 insert into cost_audit(action,ref,location_id,after_data,actor,request_id) values('branch_charge',rid,loc,p,auth.uid(),p_request);return rid;
end$$;
create function public._ops_cost_legacy(p_from date,p_to date,p_location text default null) returns table(id uuid,expense_date date,location_id text,category text,amount numeric,details text,recorded_by text,basis text) language sql stable security definer set search_path=public as $$
 with days as(select dy::date d from generate_series(p_from::timestamp,p_to::timestamp,interval '1 day') dy),
 ch as(select c.*,d.d,c.amount/(c.period_to-c.period_from+1) daily_amount from branch_charges c join days d on d.d between c.period_from and c.period_to where c.status='posted' and can_loc(c.location_id) and (p_location is null or c.location_id=p_location)),
 ct as(select c.*,d.d,_branch_sales_day(c.location_id,d.d) sales from branch_contracts c join days d on d.d>=c.starts and d.d<=coalesce(c.ends,'infinity'::date) where can_loc(c.location_id) and (p_location is null or c.location_id=p_location)),
 planned as(select c.id,c.d,c.location_id,'rent'::text category,case c.rent_period when 'day' then c.rent when 'period' then c.rent/(c.ends-c.starts+1) else c.rent/extract(day from date_trunc('month',c.d::timestamp)+interval '1 month - 1 day') end amount,'إيجار تعاقدي'::text details,'contract'::text basis from ct c where c.mode in('fixed','both')
 union all select c.id,c.d,c.location_id,'commission',((c.sales->>c.commission_basis)::numeric-case when c.commission_basis='gross_merch' then 0 else (select coalesce(sum(daily_amount),0) from ch where location_id=c.location_id and d=c.d and category='sales_discount' and cost_center='branch') end)*c.commission_pct/100,'عمولة تعاقدية','contract' from ct c where c.mode in('commission','both'))
 select e.id,e.expense_date,e.location_id,'other',e.amount,coalesce(e.details,'مصروف'),e.recorded_by,'recorded_expense' from expenses e where expense_date between p_from and p_to and can_loc(e.location_id) and (p_location is null or e.location_id=p_location) and not exists(select 1 from branch_charges c where c.expense_id=e.id and c.status='posted') and not exists(select 1 from branch_allocations a where a.expense_id=e.id and a.status='posted')
 union all select c.id,c.d,c.location_id,c.category,c.daily_amount,c.note,_wf_person(c.created_by),case when c.mode='settlement' then 'settlement' else 'additional' end from ch c where c.category<>'sales_discount'
 union all select p.id,p.d,p.location_id,p.category,p.amount,p.details,'اتفاق الفرع',p.basis from planned p where not exists(select 1 from ch where location_id=p.location_id and d=p.d and category=p.category and mode='settlement')
$$;
create function _ops_cost_rows(p_from date,p_to date,p_location text default null,p_center text default 'all',p_source text default null) returns table(id uuid,expense_date date,location_id text,category text,amount numeric,details text,recorded_by text,basis text,cost_center text,source_channel text,complete boolean,estimated boolean) language sql stable security definer set search_path=public as $$
 select b.*,coalesce(c.cost_center,e.cost_center,'branch'),c.source_channel,coalesce(c.cost_complete,true),coalesce(c.cost_estimated,false)
 from _ops_cost_legacy(p_from,p_to,p_location) b left join branch_charges c on c.id=b.id and b.basis in('additional','settlement') left join expenses e on e.id=b.id and b.basis='recorded_expense'
 where (p_center='all' or coalesce(c.cost_center,e.cost_center,'branch')=p_center) and (p_source is null or c.source_channel=p_source)
 and not exists(select 1 from cost_receipts where freight_expense_id=e.id)
 and not exists(select 1 from branch_allocations a where a.source_charge_id=c.id and a.status='posted')
$$;
create or replace function _branch_cost_rows(p_from date,p_to date,p_location text default null) returns table(id uuid,expense_date date,location_id text,category text,amount numeric,details text,recorded_by text,basis text) language sql stable security definer set search_path=public as $$select id,expense_date,location_id,category,amount,details,recorded_by,basis from _ops_cost_rows(p_from,p_to,p_location)$$;
create function _ops_discount(p_from date,p_to date,p_location text default null,p_center text default 'all',p_source text default null) returns numeric language sql stable security definer set search_path=public as $$select coalesce(sum(c.amount*greatest(0,least(p_to,c.period_to)-greatest(p_from,c.period_from)+1)/(c.period_to-c.period_from+1)),0) from branch_charges c where c.status='posted' and c.category='sales_discount' and c.period_from<=p_to and c.period_to>=p_from and can_loc(c.location_id) and (p_location is null or c.location_id=p_location) and (p_center='all' or c.cost_center=p_center) and (p_source is null or c.source_channel=p_source)$$;
create function public._ops_finance_base(p_from date,p_to date,p_location text default null,p_center text default 'all',p_source text default null) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
 perform need('rep',1);if p_center not in('all','branch','online','warehouse') or (p_source is not null and (p_center<>'online' or p_source not in('site','whatsapp','facebook'))) then raise exception 'راجع النشاط والقناة';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then raise exception 'اختر يومًا أو شهرًا أو فترة لا تزيد عن سنة';end if;
 if p_location is not null then perform need_loc(p_location);end if;
 return (with bounds as(select p_from::timestamp at time zone 'Africa/Cairo' a,(p_to+1)::timestamp at time zone 'Africa/Cairo' b),
 all_s as(select s.*,coalesce(o.shipping,0) shipping,coalesce(o.cashback_used,0) redeemed,
  coalesce(o.channel,case when s.channel='website' then 'site' else s.channel end) source,
  coalesce(c.name,o.name) customer_name,coalesce(c.phone,o.phone) customer_phone,
  o.order_no,coalesce((select sum(qty*price) from sale_items where sale_id=s.id),s.subtotal,s.total) item_gross
 from sales s left join orders o on o.sale_id=s.id left join customers c on c.user_id=s.customer_id
 where _ops_center_match(s.id,p_center,p_source) and can_loc(s.location_id) and (p_location is null or s.location_id=p_location)),
 s as(select x.* from all_s x,bounds where voided_at is null and created_at>=a and created_at<b),
 r as(select r.*,s.source,s.employee seller, s.user_id seller_id,
  case when s.total>0 then round(r.total*greatest(s.total-s.shipping,0)/s.total,2) else 0 end merchandise_refund
 from returns r join all_s s on s.id=r.sale_id,bounds where s.voided_at is null and r.status='posted' and r.created_at>=a and r.created_at<b),
 v as(select x.* from all_s x,bounds where voided_at>=a and voided_at<b),
 exp as(select x.* from expenses x where (p_center='all' or x.cost_center=p_center) and p_source is null and expense_date between p_from and p_to and can_loc(location_id) and (p_location is null or location_id=p_location)),
 wd as(select w.*,coalesce(w.total,(select sum(i.qty*coalesce(i.price,p.price,0)) from withdrawal_items i join products p on p.id=i.product_id where i.withdrawal_id=w.id),0) value from withdrawals w
 where wdate between p_from and p_to and can_loc(location_id) and (p_location is null or location_id=p_location)),
 mov as(select m.*,p.code,p.name product_name,p.size_label from movements m join products p on p.id=m.product_id,bounds where m.created_at>=a and m.created_at<b and can_loc(m.location_id) and (p_location is null or m.location_id=p_location)),
 pending as(select * from orders,bounds where p_center in('all','online') and (p_source is null or channel=p_source) and placed_at>=a and placed_at<b and status in('new','confirmed') and sale_id is null and can_loc(source_location) and (p_location is null or source_location=p_location)),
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
create function public._ops_profit_rows(p_from date,p_to date,p_location text default null,p_center text default 'all',p_source text default null) returns jsonb language sql stable security definer set search_path=public as $$
 with bounds as(select p_from::timestamp at time zone 'Africa/Cairo' a,(p_to+1)::timestamp at time zone 'Africa/Cairo' b),
 s as(select x.* from posted_sales x,bounds where _ops_center_match(x.id,p_center,p_source) and x.created_at>=a and x.created_at<b and can_loc(x.location_id) and (p_location is null or x.location_id=p_location)),
 r as(select r.* from returns r join posted_sales s on s.id=r.sale_id,bounds where _ops_center_match(s.id,p_center,p_source) and r.status='posted' and r.created_at>=a and r.created_at<b and can_loc(r.location_id) and (p_location is null or r.location_id=p_location)),
 items as(select s.id sale_id,s.location_id,s.created_at,s.employee,l.*,p.name,p.code,p.size_label from s cross join lateral _profit_sale_lines(s.id) l join products p on p.id=l.product_id),
 back as(select r.id return_id,r.sale_id,r.location_id,l.product_id,i.qty,l.cost*i.qty/nullif(l.qty,0) cost,l.complete,l.estimated from r join return_items i on i.return_id=r.id cross join lateral _profit_sale_lines(r.sale_id) l where l.product_id=i.product_id),
 gifts as(select s.id sale_id,s.location_id,g.*,p.name from s cross join lateral _profit_gifts(s.id) g join products p on p.id=g.product_id),
 loss as(select m.* from cost_movements m,bounds where p_center in('all','branch') and p_source is null and m.created_at>=a and m.created_at<b and m.kind='adjust' and m.qty<0 and can_loc(m.location_id) and (p_location is null or m.location_id=p_location)
 and not exists(select 1 from sales where id=m.ref) and not exists(select 1 from returns where id=m.ref) and not exists(select 1 from fulfillment_tasks where id=m.ref or stock_ref=m.ref) and not exists(select 1 from voucher_requests where id=m.ref)),
 missing as(select count(*) n from s where not exists(select 1 from sale_items where sale_id=s.id)),
 totals as(select (select coalesce(sum(cost),0) from items)-(select coalesce(sum(cost),0) from back) cogs,(select coalesce(sum(cost),0) from gifts) gift_cost,(select coalesce(-sum(value_delta),0) from loss) inventory_loss,
 (select count(*) from items where not complete)+(select count(*) from back where not complete)+(select count(*) from gifts where not complete)+(select count(*) from loss where not complete)+(select n from missing) unknown_rows,
 (select count(*) from items where estimated)+(select count(*) from back where estimated)+(select count(*) from gifts where estimated)+(select count(*) from loss where estimated_delta<>0) estimated_rows)
 select jsonb_build_object('totals',(select to_jsonb(t) from totals t),'items',(select coalesce(jsonb_agg(to_jsonb(i) order by created_at desc,sale_id,product_id),'[]') from items i),'return_costs',(select coalesce(jsonb_agg(to_jsonb(b)),'[]') from back b),'gifts',(select coalesce(jsonb_agg(to_jsonb(g)),'[]') from gifts g),'inventory_losses',(select coalesce(jsonb_agg(to_jsonb(l)),'[]') from loss l))
$$;
create function public.app_profit_period_v2(p_from date,p_to date,p_location text default null,p_center text default 'all',p_source text default null) returns jsonb language plpgsql stable security definer set search_path=public as $$declare base jsonb;p jsonb;t jsonb;expenses numeric;adj numeric;complete boolean;products jsonb;unknown_expenses integer;unassigned_channel integer;begin
 perform need('rep',1);if greatest(my_perm('costs'),my_perm('branch_fin'))<1 then raise exception 'عرض الأرباح يحتاج صلاحية التكاليف أو حسابات الفروع';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then raise exception 'راجع الفترة (حتى سنة)';end if;if p_location is not null then perform need_loc(p_location);end if;
 base:=_ops_finance_base(p_from,p_to,p_location,p_center,p_source);p:=_ops_profit_rows(p_from,p_to,p_location,p_center,p_source);t:=p->'totals';select coalesce(sum(amount),0) into expenses from _ops_cost_rows(p_from,p_to,p_location,p_center,p_source);adj:=_ops_discount(p_from,p_to,p_location,p_center,p_source);select count(*) into unknown_expenses from _ops_cost_rows(p_from,p_to,p_location,p_center,p_source) cr where not cr.complete;
 select count(*) into unassigned_channel from _ops_cost_rows(p_from,p_to,p_location,'online',null) where source_channel is null and amount<>0 and p_source is not null;
 t:=t||jsonb_build_object('unknown_rows',(t->>'unknown_rows')::int+unknown_expenses,'unassigned_channel_costs',unassigned_channel);
 complete:=unassigned_channel=0 and (t->>'unknown_rows')::int=0 and abs((base->'totals'->>'unallocated_merchandise')::numeric)<0.005;
 select coalesce(jsonb_agg(x||jsonb_build_object('cogs',v.cost,'complete',v.complete,'estimated',v.estimated,'gross_profit',case when v.complete then (x->>'net_revenue')::numeric-v.cost end)),'[]') into products
 from jsonb_array_elements(base->'products') x cross join lateral(
 select coalesce(sum(cost),0) cost,coalesce(bool_and(ok),false) complete,coalesce(bool_or(est),false) estimated from(
 select (j->>'cost')::numeric cost,(j->>'complete')::boolean ok,(j->>'estimated')::boolean est from jsonb_array_elements(p->'items') j where j->>'product_id'=x->>'product_id'
 union all select -(j->>'cost')::numeric,(j->>'complete')::boolean,(j->>'estimated')::boolean from jsonb_array_elements(p->'return_costs') j where j->>'product_id'=x->>'product_id') z) v;
 return p||jsonb_build_object('products',products,'from',p_from,'to',p_to,'location',p_location,'cost_center',p_center,'source',p_source,'totals',t||jsonb_build_object('net_sales',base->'totals'->'net_sales','merchandise_net',base->'totals'->'merchandise_net','shipping_net',(base->'totals'->>'shipping')::numeric-(base->'totals'->>'shipping_refund')::numeric,'discount_adjustments',adj,'expenses',expenses,'complete',complete,
 'gross_profit',case when complete then (base->'totals'->>'merchandise_net')::numeric-adj-(t->>'cogs')::numeric end,
 'operating_profit',case when complete then (base->'totals'->>'net_sales')::numeric-adj-(t->>'cogs')::numeric-(t->>'gift_cost')::numeric-(t->>'inventory_loss')::numeric-expenses end));
end$$;
create or replace function app_profit_period(p_from date,p_to date,p_location text default null) returns jsonb language sql stable security definer set search_path=public as $$select app_profit_period_v2(p_from,p_to,p_location,case when p_location is null then 'all' else 'branch' end,null)$$;
create function public.app_finance_period_v2(p_from date,p_to date,p_location text default null,p_center text default 'all',p_source text default null) returns jsonb language plpgsql stable security definer set search_path=public as $$declare d jsonb;t jsonb;ex jsonb;days jsonb;events jsonb;n numeric;adj numeric;begin
 d:=_ops_finance_base(p_from,p_to,p_location,p_center,p_source);t:=d->'totals';select coalesce(sum(amount),0),coalesce(jsonb_agg(to_jsonb(x) order by expense_date desc,id),'[]') into n,ex from _ops_cost_rows(p_from,p_to,p_location,p_center,p_source) x;adj:=_ops_discount(p_from,p_to,p_location,p_center,p_source);
 select jsonb_agg(day||jsonb_build_object('expenses',(select coalesce(sum(amount),0) from _ops_cost_rows((day->>'day')::date,(day->>'day')::date,p_location,p_center,p_source))) order by day->>'day') into days from jsonb_array_elements(d->'days') day;
 select coalesce(jsonb_agg(v order by v->>'at' desc),'[]') into events from (select v from jsonb_array_elements(d->'events') v where v->>'kind'<>'expense' union all select jsonb_build_object('at',(x.expense_date::timestamp at time zone 'Africa/Cairo'),'kind','expense','ref',x.id,'actor',x.recorded_by,'location_id',x.location_id,'amount',-x.amount,'title',x.details) from _ops_cost_rows(p_from,p_to,p_location,p_center,p_source) x) q;
 return d||jsonb_build_object('cost_center',p_center,'source',p_source,'totals',t||jsonb_build_object('expenses',n,'branch_discount_adjustments',adj,'adjusted_net_sales',(t->>'net_sales')::numeric-adj,'sales_less_expenses',(t->>'net_sales')::numeric-adj-n),'expenses',ex,'days',days,'events',events);
end$$;
create or replace function app_finance_period(p_from date,p_to date,p_location text default null) returns jsonb language sql stable security definer set search_path=public as $$select app_finance_period_v2(p_from,p_to,p_location,'all',null)$$;
alter function app_branch_accounts(date,date,text) rename to _ops_branch_accounts_legacy;
create function app_branch_accounts(p_from date,p_to date,p_location text default null) returns jsonb language plpgsql stable security definer set search_path=public as $$declare d jsonb;begin
 d:=_ops_branch_accounts_legacy(p_from,p_to,p_location);
 return d||jsonb_build_object('online',app_profit_period_v2(p_from,p_to,p_location,'online',null),'warehouse',app_profit_period_v2(p_from,p_to,p_location,'warehouse',null),'cost_rows',(select coalesce(jsonb_agg(to_jsonb(c) order by expense_date desc),'[]') from _ops_cost_rows(p_from,p_to,p_location) c));
end$$;
create function app_ops_allocate(p jsonb,p_request uuid) returns uuid language plpgsql security definer set search_path=public as $$declare a branch_allocations;e expenses;c branch_charges;rid uuid;total numeric:=(p->>'total')::numeric;parts jsonb:=p->'parts';x jsonb;newparts jsonb:='[]';weights jsonb:='[]';den numeric:=0;w numeric;share numeric;used numeric:=0;i int:=0;n int;method text:=coalesce(p->>'method','manual');df date:=(p->>'from')::date;dt date:=(p->>'to')::date;cat text:=coalesce(p->>'category','other');eid uuid:=nullif(p->>'expense_id','')::uuid;cid uuid:=nullif(p->>'source_charge_id','')::uuid;cost_ok boolean:=true;cost_est boolean:=false;child uuid;begin
 perform need('branch_fin',2);if p_request is null then raise exception 'رقم العملية ناقص';end if;perform pg_advisory_xact_lock(hashtext(p_request::text));select * into a from branch_allocations where request_id=p_request;if found then if a.created_by is distinct from auth.uid() then raise exception 'رقم العملية مستخدم';end if;return a.id;end if;
 if not _ops_money(total,true) or method not in('manual','percent','equal','sales') or df is null or dt is null or dt<df or dt-df>366 or cat not in('rent','commission','transport','wages','utilities','samples','breakage','shipping','other') or length(trim(coalesce(p->>'note','')))<3 or jsonb_typeof(parts)<>'array' or jsonb_array_length(parts) not between 1 and 100 or (eid is not null and cid is not null) then raise exception 'راجع مبلغ وفترة وطريقة التوزيع ومصدره';end if;
 if eid is not null then
  select * into e from expenses where id=eid for update;if not found or e.amount<>total then raise exception 'المصروف الأصلي لا يطابق الإجمالي';end if;perform need_loc(e.location_id);
  if exists(select 1 from branch_charges where expense_id=eid and status='posted') or exists(select 1 from cost_receipts where freight_expense_id=eid) then raise exception 'المصروف محمل بالفعل';end if;
 end if;
 if cid is not null then
  select * into c from branch_charges where id=cid for update;if not found or c.status<>'posted' or c.amount<>total or c.mode not in('additional','settlement') or c.trip_id is not null or c.category='sales_discount' or exists(select 1 from collection_entries where fee_charge_id=cid and canceled_at is null) then raise exception 'قيد المصدر غير متاح للتوزيع';end if;perform need_loc(c.location_id);cost_ok:=c.cost_complete;cost_est:=c.cost_estimated;
 end if;
 for x in select * from jsonb_array_elements(parts) loop
  perform need_loc(x->>'location_id');if coalesce(x->>'cost_center','branch') not in('branch','online','warehouse') or (nullif(x->>'source_channel','') is not null and (x->>'cost_center'<>'online' or x->>'source_channel' not in('site','whatsapp','facebook'))) then raise exception 'راجع جهات التحميل والقنوات';end if;
  if method='equal' then w:=1;elsif method='percent' then w:=(x->>'percent')::numeric;elsif method='sales' then w:=greatest((_ops_finance_base(df,dt,x->>'location_id',coalesce(x->>'cost_center','branch'),nullif(x->>'source_channel',''))->'totals'->>'merchandise_net')::numeric,0);else w:=(x->>'amount')::numeric;end if;
  if w is null or w<0 then raise exception 'نصيب الفرع غير صحيح';end if;weights:=weights||jsonb_build_array(x||jsonb_build_object('weight',w));den:=den+w;
 end loop;
 if den<=0 or (method='manual' and den<>total) or (method='percent' and den<>100) then raise exception 'مجموع الأنصبة لا يساوي الإجمالي أو لا توجد مبيعات موجبة للتوزيع';end if;
 n:=jsonb_array_length(weights);for x in select * from jsonb_array_elements(weights) loop
  i:=i+1;share:=case when method='manual' then (x->>'weight')::numeric when i=n then total-used else floor(total*100*(x->>'weight')::numeric/den)/100 end;if share<>round(share,2) then raise exception 'مبالغ التوزيع بدقة القرش';end if;used:=used+share;newparts:=newparts||jsonb_build_array(x||jsonb_build_object('amount',share));
 end loop;
 insert into branch_allocations(expense_id,source_charge_id,total,parts,created_by,request_id) values(eid,cid,total,newparts,auth.uid(),p_request) returning id into rid;
 for x in select * from jsonb_array_elements(newparts) loop
  child:=app_branch_charge(jsonb_build_object('location_id',x->>'location_id','category',cat,'amount',x->'amount','period_from',df,'period_to',dt,'trip_id',rid,'cost_center',coalesce(x->>'cost_center','branch'),'source_channel',x->>'source_channel','note',p->>'note'),gen_random_uuid());
  update branch_charges set cost_complete=cost_ok,cost_estimated=cost_est where id=child;
 end loop;
 insert into cost_audit(action,ref,after_data,actor,request_id) values('allocation',rid,p||jsonb_build_object('parts',newparts,'source_charge_id',cid,'source_expense',eid),auth.uid(),p_request);return rid;
end$$;
alter function app_branch_charge_cancel(uuid,text) rename to _ops_charge_cancel_legacy;
create function app_branch_charge_cancel(p_id uuid,p_reason text) returns void language plpgsql security definer set search_path=public as $$declare c branch_charges;begin
 perform need('branch_fin',3);select * into c from branch_charges where id=p_id for update;if not found then raise exception 'القيد غير موجود';end if;perform need_loc(c.location_id);
 if c.work_day_id is not null then raise exception 'أعد فتح يوم الموظف لتصحيح تحميل الأجر';end if;
 if c.print_op_id is not null then raise exception 'صحح رصيد وحركة المطبوعات؛ تكلفة الاستهلاك مرتبطة بأصلها';end if;
 if exists(select 1 from collection_entries where fee_charge_id=p_id and canceled_at is null) then raise exception 'ألغ أو صحح قيد التحصيل المرتبط أولًا';end if;
 if exists(select 1 from branch_allocations where source_charge_id=p_id and status='posted') then raise exception 'ألغ توزيع المصدر أولًا';end if;perform _ops_charge_cancel_legacy(p_id,p_reason);
end$$;
create function app_expense_center(p_id uuid,p_center text,p_reason text) returns void language plpgsql security definer set search_path=public as $$declare e expenses;begin
 perform need('branch_fin',2);select * into e from expenses where id=p_id for update;if not found then raise exception 'المصروف غير موجود';end if;perform need_loc(e.location_id);if p_center not in('branch','online','warehouse') or length(trim(coalesce(p_reason,'')))<3 then raise exception 'حدد جهة التحميل واكتب السبب';end if;
 update expenses set cost_center=p_center where id=p_id;insert into cost_audit(action,ref,location_id,before_data,after_data,reason,actor) values('expense_center',p_id,e.location_id,to_jsonb(e),jsonb_build_object('cost_center',p_center),p_reason,auth.uid());
end$$;
create function app_workspace_home() returns jsonb language plpgsql stable security definer set search_path=public as $$declare finance jsonb;profit jsonb;begin
 if my_role() is null then raise exception 'غير مسموح';end if;
 if my_perm('rep')>=1 then finance:=app_finance_period_v2(_cairo_today(),_cairo_today(),null,'all',null)->'totals';if greatest(my_perm('costs'),my_perm('branch_fin'))>=1 then profit:=app_profit_period_v2(_cairo_today(),_cairo_today(),null,'all',null)->'totals';end if;end if;
 return jsonb_build_object('day',_cairo_today(),'finance',finance,'profit',profit,'cash',case when my_perm('rep')>=1 then _ops_close_money(_cairo_today(),_cairo_today(),null,null) when my_perm('sell')>=2 then _ops_close_money(_cairo_today(),_cairo_today(),auth.uid(),null) end,
 'tasks',(select coalesce(jsonb_agg(_wf_task_json(t,false) order by created_at),'[]') from fulfillment_tasks t where state in('queued','partial') and _wf_allowed(t)),
 'work_tasks',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'label',label,'state',state,'work_day',work_day,'employee',_wf_person(assigned_to)) order by work_day),'[]') from work_tasks t where _ops_work_can(t) and state in('queued','running') and work_day<=_cairo_today()),
 'print_alerts',(select coalesce(jsonb_agg(jsonb_build_object('item_id',i.id,'name',i.name,'location_id',s.location_id,'qty',s.qty,'reorder_qty',i.reorder_qty)),'[]') from print_stock s join print_items i on i.id=s.item_id where i.active and s.qty<=i.reorder_qty and can_loc(s.location_id) and my_perm('prints')>=1),
 'unallocated_wages',(select coalesce(sum(unallocated),0) from work_days where status='approved' and day>=date_trunc('month',_cairo_today())::date and day<=_cairo_today() and can_loc(location_id) and my_perm('work')>=3),
 'collections',case when my_perm('collect')>=1 then app_collections_period(_cairo_today(),_cairo_today(),null)->'totals' end);
end$$;
create function app_cost_receipt_context(p_location text) returns jsonb language plpgsql stable security definer set search_path=public as $$begin
 perform need('costs',2);perform need('move_recv',2);perform need_loc(p_location);
 return jsonb_build_object('expenses',(select coalesce(jsonb_agg(to_jsonb(e) order by expense_date desc),'[]') from expenses e where location_id=p_location and not exists(select 1 from cost_receipts where freight_expense_id=e.id) and not exists(select 1 from branch_charges where expense_id=e.id and status='posted') and not exists(select 1 from branch_allocations where expense_id=e.id and status='posted')),
 'people',(select coalesce(jsonb_agg(jsonb_build_object('id',p.user_id,'name',_wf_person(p.user_id)) order by p.full_name),'[]') from profiles p where p.active and (p.user_id=auth.uid() or (my_perm('work')>=2 and can_loc(p.location_id)))));
end$$;
create function app_cost_freight_preview(p_lines jsonb,p_freight numeric,p_method text) returns jsonb language plpgsql stable security definer set search_path=public as $$begin perform need('costs',2);return _ops_freight(p_lines,p_freight,p_method);end$$;
create function app_cost_receive_v3(p_location text,p_supplier uuid,p_lines jsonb,p_freight numeric,p_method text,p_note text,p_request uuid,p_freight_expense uuid default null,p_receiver uuid default null) returns jsonb language plpgsql security definer set search_path=public as $$declare rid uuid;tid uuid;begin
 rid:=app_cost_receive_v2(p_location,p_supplier,p_lines,p_freight,p_method,p_note,p_request,p_freight_expense);
 if p_receiver is not null then tid:=app_work_task_save(jsonb_build_object('assigned_to',p_receiver,'work_day',(select (created_at at time zone 'Africa/Cairo')::date from cost_receipts where id=rid),'label','استلام شحنة مورد · '||coalesce((select name from suppliers where id=p_supplier),'مورد غير محدد'),'activity','receiving','source_location',p_location,'receipt_id',rid,'supplier_id',p_supplier,'note',p_note),p_request);end if;
 return jsonb_build_object('receipt_id',rid,'work_task_id',tid);
end$$;

create or replace function public.app_inventory_suppliers() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if greatest(my_perm('stock'),my_perm('all'),my_perm('prod'),my_perm('sup'),my_perm('valuation'),my_perm('prints'),my_perm('branch_fin'))<1 then raise exception 'غير مسموح'; end if;
  return jsonb_build_object('suppliers',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by name),'[]') from suppliers),
    'items',(select coalesce(jsonb_agg(jsonb_build_object('supplier_id',supplier_id,'product_id',product_id)),'[]') from supplier_items));
end $$;

create or replace function public.app_branch_allocation_cancel(p_id uuid,p_reason text) returns void language plpgsql security definer set search_path=public as $$declare a branch_allocations;c branch_charges;begin
 perform need('branch_fin',3);select * into a from branch_allocations where id=p_id for update;if not found then raise exception 'التوزيع غير موجود';end if;if a.status='canceled' then return;end if;if length(trim(coalesce(p_reason,'')))<3 then raise exception 'اكتب سبب الإلغاء';end if;
 if a.source_charge_id is not null then perform need_loc((select location_id from branch_charges where id=a.source_charge_id));end if;
 if a.expense_id is not null then perform need_loc((select location_id from expenses where id=a.expense_id));end if;
 for c in select * from branch_charges where trip_id=p_id loop perform need_loc(c.location_id);end loop;
 update branch_charges set status='canceled',canceled_at=now(),canceled_by=auth.uid() where trip_id=p_id;
 update branch_allocations set status='canceled' where id=p_id;
 insert into cost_audit(action,ref,before_data,reason,actor) values('allocation_canceled',p_id,to_jsonb(a),p_reason,auth.uid());
end$$;

create function app_expense_accounts() returns jsonb language plpgsql stable security definer set search_path=public as $$begin
 perform need('exp',2);return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'location_id',location_id,'method',method) order by name),'[]') from collection_accounts where active and can_loc(location_id));end$$;
create function app_expense_add_v2(p_location text,p_amount numeric,p_tag text,p_note text,p_request uuid,p_center text default 'branch',p_method text default 'cash',p_account uuid default null) returns uuid language plpgsql security definer set search_path=public as $$declare eid uuid;old expenses;a collection_accounts;begin
 perform need('exp',2);perform need_loc(p_location);
 if p_request is null or not _ops_money(p_amount,true) or p_center is null or p_center not in('branch','online','warehouse') or p_method is null or p_method not in('cash','instapay','vodafone') then raise exception 'راجع قيمة المصروف وجهة التحميل وطريقة الدفع';end if;
 if p_account is not null then select * into a from collection_accounts where id=p_account for update;if not found or not a.active or a.method<>p_method then raise exception 'حدد حساب دفع فعال مطابق للطريقة';end if;perform need_loc(a.location_id);end if;
 perform pg_advisory_xact_lock(hashtext(p_request::text));select * into old from expenses where request_id=p_request;
 if found then
 if old.user_id<>auth.uid() or old.location_id<>p_location or old.amount<>p_amount or old.cost_center<>p_center or old.paid_method<>p_method or old.account_id is distinct from p_account or coalesce(old.tag,'')<>trim(coalesce(p_tag,'')) or coalesce(old.details,'')<>left(trim(coalesce(p_note,'')),500) then raise exception 'مرجع المصروف مستخدم لبيانات مختلفة';end if;return old.id;end if;
 eid:=app_expense_add(p_location,p_amount,p_tag,p_note,p_request);
 update expenses set cost_center=p_center,paid_method=p_method,account_id=p_account where id=eid;
 insert into cost_audit(action,ref,location_id,after_data,reason,actor) values('expense_recorded',eid,p_location,jsonb_build_object('amount',p_amount,'cost_center',p_center,'paid_method',p_method,'account_id',p_account),p_note,auth.uid());return eid;
end$$;

-- No indirect access to private helpers is granted by introducing the new RPCs.
do $$declare r record;begin for r in select p.oid::regprocedure sig,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (p.proname like '\_ops\_%' escape '\' or p.proname in('app_finance_period','app_finance_period_v2','app_profit_period','app_profit_period_v2','app_branch_accounts','app_branch_charge','app_branch_charge_cancel','app_branch_allocation_cancel','app_ops_allocate','app_expense_center','app_workspace_home','app_inventory_suppliers','app_cost_receipt_context','app_cost_freight_preview','app_cost_receive_v3','app_expense_accounts','app_expense_add_v2')) loop execute 'revoke all on function '||r.sig||' from public,anon,authenticated';if r.proname like 'app_%' then execute 'grant execute on function '||r.sig||' to authenticated';end if;end loop;end$$;
notify pgrst,'reload schema';
commit;
