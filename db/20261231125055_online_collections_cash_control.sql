-- Explicit online collections. Shipping/fulfillment never creates a cash receipt.
begin;
set local lock_timeout='5s';
alter table branch_charges add column cost_center text not null default 'branch' check(cost_center in('branch','online','warehouse'));
alter table branch_charges add column source_channel text check(source_channel in('site','whatsapp','facebook'));
alter table expenses add column cost_center text not null default 'branch' check(cost_center in('branch','online','warehouse'));
create table collection_accounts(id uuid primary key default gen_random_uuid(),name text not null,location_id text not null references locations(id),method text not null check(method in('cash','instapay','vodafone')),holder_id uuid references profiles(user_id),active boolean not null default true,created_by uuid,created_at timestamptz not null default now());
alter table expenses add column paid_method text not null default 'cash' check(paid_method in('cash','instapay','vodafone')),add column account_id uuid references collection_accounts(id);
create table collection_entries(id uuid primary key default gen_random_uuid(),order_id uuid not null references orders(id),account_id uuid not null references collection_accounts(id),direction text not null check(direction in('receipt','refund')),amount numeric(18,2) not null check(amount>0),fee numeric(18,2) not null default 0 check(fee>=0 and fee<=amount),from_carrier boolean not null default false,event_at timestamptz not null,reference text,note text not null,created_by uuid not null,created_at timestamptz not null default now(),request_id uuid unique not null,canceled_at timestamptz,canceled_by uuid,cancel_reason text,fee_charge_id uuid references branch_charges(id),check(direction='receipt' or fee=0));
create index collection_order_entries on collection_entries(order_id,event_at) where canceled_at is null;
create index collection_account_entries on collection_entries(account_id,event_at) where canceled_at is null;
create table collection_carrier_observations(id uuid primary key default gen_random_uuid(),order_id uuid not null references orders(id),amount numeric(18,2) not null check(amount>=0),observed_at timestamptz not null,reference text,note text not null,created_by uuid not null,created_at timestamptz not null default now(),request_id uuid unique not null);
create table collection_audit(id uuid primary key default gen_random_uuid(),action text not null,ref uuid,location_id text,actor uuid not null,at timestamptz not null default now(),before_data jsonb,after_data jsonb,reason text);
do $$declare t text;begin foreach t in array array['collection_accounts','collection_entries','collection_carrier_observations','collection_audit'] loop execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from public,anon,authenticated',t);end loop;end$$;
-- An account is a destination for recorded collections, not an invented opening balance.
insert into collection_accounts(name,location_id,method) select name||' · درج نقدي',id,'cash' from locations;
create function _ops_money(v numeric,positive boolean default false) returns boolean language sql immutable as $$select coalesce(v is not null and v between 0 and 1000000000 and v=round(v,2) and (not positive or v>0),false)$$;
create function _ops_online(p_sale uuid) returns boolean language sql stable security definer set search_path=public as $$select coalesce((select channel in('website','site','whatsapp','facebook') from sales where id=p_sale),false) or exists(select 1 from orders where sale_id=p_sale)$$;
create function _ops_channel(p_sale uuid) returns text language sql stable security definer set search_path=public as $$select coalesce((select channel from orders where sale_id=p_sale limit 1),(select case when channel='website' then 'site' else channel end from sales where id=p_sale),'branch')$$;
create function _ops_collection(p_order uuid) returns jsonb language sql stable security definer set search_path=public as $$
 with o as(select o.*,case when o.status='cancelled' or s.voided_at is not null then 0 else greatest(o.total-coalesce((select sum(total) from returns where sale_id=o.sale_id and status='posted'),0),0) end due from orders o left join sales s on s.id=o.sale_id where o.id=p_order),
 e as(select coalesce(sum(amount) filter(where direction='receipt'),0) received,coalesce(sum(amount) filter(where direction='refund'),0) refunded,coalesce(sum(fee),0) fees,coalesce(sum(amount) filter(where direction='receipt' and from_carrier),0) carrier_settled,count(*) n from collection_entries where order_id=p_order and canceled_at is null),
 c as(select amount,observed_at,reference from collection_carrier_observations where order_id=p_order order by created_at desc,id desc limit 1),
 x as(select o.due,e.*,received-refunded net_received,coalesce((select amount from c),0) carrier_confirmed from o,e)
 select jsonb_build_object('due',due,'received',received,'refunded',refunded,'net_received',net_received,'fees',fees,'remaining',greatest(due-net_received,0),'refund_due',greatest(net_received-due,0),'carrier_confirmed',carrier_confirmed,'carrier_held',greatest(carrier_confirmed-carrier_settled,0),
 'status',case when net_received>due then 'refund_due' when due>0 and net_received>=due then 'paid' when net_received>0 then 'partial' when n>0 and due=0 then 'refunded' when carrier_confirmed>carrier_settled then 'carrier' else 'unconfirmed' end,'confirmed',n>0,'carrier_observed_at',(select observed_at from c)) from x
$$;
create function app_collection_account_save(p jsonb,p_reason text) returns uuid language plpgsql security definer set search_path=public as $$declare rid uuid:=coalesce(nullif(p->>'id','')::uuid,gen_random_uuid());old collection_accounts;loc text:=p->>'location_id';begin
 perform need('collect',3);perform need_loc(loc);if length(trim(coalesce(p->>'name','')))<2 or length(trim(coalesce(p_reason,'')))<3 then raise exception 'اسم الحساب وسبب التسجيل مطلوبان';end if;
 select * into old from collection_accounts where id=rid for update;if found then perform need_loc(old.location_id);if old.location_id<>loc or ((old.method is distinct from p->>'method' or old.holder_id is distinct from nullif(p->>'holder_id','')::uuid) and (exists(select 1 from collection_entries where account_id=rid) or exists(select 1 from expenses where account_id=rid))) then raise exception 'لا تغير وسيلة أو مسؤول حساب عليه حركات؛ أضف حسابًا جديدًا للمسؤول الجديد';end if;end if;
 if nullif(p->>'holder_id','') is not null and not exists(select 1 from profiles where user_id=(p->>'holder_id')::uuid and active) then raise exception 'حدد مسؤول حساب فعال';end if;
 insert into collection_accounts(id,name,location_id,method,holder_id,active,created_by) values(rid,left(trim(p->>'name'),150),loc,p->>'method',nullif(p->>'holder_id','')::uuid,coalesce((p->>'active')::boolean,true),auth.uid()) on conflict(id) do update set name=excluded.name,method=excluded.method,holder_id=excluded.holder_id,active=excluded.active;
 insert into collection_audit(action,ref,location_id,actor,before_data,after_data,reason) values('account',rid,loc,auth.uid(),to_jsonb(old),p,p_reason);return rid;
end$$;
create function app_collection_record(p jsonb,p_request uuid) returns uuid language plpgsql security definer set search_path=public as $$
declare o orders;a collection_accounts;e collection_entries;rid uuid;fee_id uuid;sm jsonb;amt numeric:=(p->>'amount')::numeric;fee numeric:=coalesce((p->>'fee')::numeric,0);dir text:=coalesce(p->>'direction','receipt');at timestamptz:=(p->>'event_at')::timestamptz;note text:=trim(coalesce(p->>'note',''));begin
 perform need('collect',2);if p_request is null then raise exception 'رقم العملية ناقص';end if;perform pg_advisory_xact_lock(hashtext(p_request::text));select * into e from collection_entries where request_id=p_request;if found then if e.created_by is distinct from auth.uid() or e.order_id is distinct from (p->>'order_id')::uuid then raise exception 'رقم العملية مستخدم';end if;return e.id;end if;
 select * into o from orders where id=(p->>'order_id')::uuid for update;if not found then raise exception 'الطلب غير موجود';end if;perform need_loc(o.source_location);
 select * into a from collection_accounts where id=(p->>'account_id')::uuid for update;if not found or not a.active then raise exception 'حدد حساب تحصيل فعال';end if;perform need_loc(a.location_id);
 if not _ops_money(amt,true) or not _ops_money(fee) or fee>amt or dir not in('receipt','refund') or (dir='refund' and fee<>0) or at is null or at>now()+interval '5 minutes' or length(note)<3 then raise exception 'راجع المبلغ والتاريخ والبيان';end if;
 sm:=_ops_collection(o.id);
 if dir='receipt' and (o.status='cancelled' or amt>(sm->>'remaining')::numeric) then raise exception 'المبلغ أكبر من المتبقي أو الطلب ملغي';end if;
 if dir='refund' and amt>(sm->>'net_received')::numeric then raise exception 'رد الفلوس أكبر من صافي التحصيل المثبت؛ راجع أصل التحصيل';end if;
 if fee>0 then
  insert into branch_charges(location_id,category,amount,period_from,period_to,mode,note,created_by,request_id,cost_center,source_channel)
  values(o.source_location,'shipping',fee,(at at time zone 'Africa/Cairo')::date,(at at time zone 'Africa/Cairo')::date,'additional','رسوم تخصم من تحصيل طلب #'||o.order_no||' · '||note,auth.uid(),gen_random_uuid(),'online',o.channel) returning id into fee_id;
 end if;
 insert into collection_entries(order_id,account_id,direction,amount,fee,from_carrier,event_at,reference,note,created_by,request_id,fee_charge_id) values(o.id,a.id,dir,amt,fee,coalesce((p->>'from_carrier')::boolean,false),at,left(p->>'reference',200),left(note,1000),auth.uid(),p_request,fee_id) returning id into rid;
 insert into collection_audit(action,ref,location_id,actor,after_data) values(dir,rid,a.location_id,auth.uid(),p);return rid;
end$$;
create function app_collection_cancel(p_id uuid,p_reason text) returns void language plpgsql security definer set search_path=public as $$declare e collection_entries;o orders;begin
 perform need('collect',3);select order_id into o.id from collection_entries where id=p_id;if not found then raise exception 'القيد غير موجود';end if;
 select ord.* into o from orders ord where ord.id=o.id for update;perform need_loc(o.source_location);select * into e from collection_entries where id=p_id for update;perform need_loc((select location_id from collection_accounts where id=e.account_id));if e.canceled_at is not null then return;end if;
 if length(trim(coalesce(p_reason,'')))<3 then raise exception 'اكتب سبب الإلغاء';end if;
 if e.direction='receipt' and exists(select 1 from collection_entries x where x.order_id=e.order_id and x.canceled_at is null and x.direction='refund') then raise exception 'ألغ قيود رد الفلوس التابعة أولًا';end if;
 update collection_entries set canceled_at=now(),canceled_by=auth.uid(),cancel_reason=p_reason where id=p_id;
 if e.fee_charge_id is not null then update branch_charges set status='canceled',canceled_at=now(),canceled_by=auth.uid() where id=e.fee_charge_id;end if;
 insert into collection_audit(action,ref,location_id,actor,before_data,reason) values('canceled',p_id,o.source_location,auth.uid(),to_jsonb(e),p_reason);
end$$;
create function app_collection_carrier(p_order uuid,p_amount numeric,p_at timestamptz,p_reference text,p_note text,p_request uuid) returns uuid language plpgsql security definer set search_path=public as $$declare o orders;v collection_carrier_observations;begin
 perform need('collect',2);if p_request is null then raise exception 'رقم العملية ناقص';end if;perform pg_advisory_xact_lock(hashtext(p_request::text));select * into v from collection_carrier_observations where request_id=p_request;if found then if v.created_by is distinct from auth.uid() then raise exception 'رقم العملية مستخدم';end if;return v.id;end if;
 select * into o from orders where id=p_order for update;if not found then raise exception 'الطلب غير موجود';end if;perform need_loc(o.source_location);
 if not _ops_money(p_amount) or p_amount>o.total or p_at is null or p_at>now()+interval '5 minutes' or length(trim(coalesce(p_note,'')))<3 then raise exception 'راجع مبلغ وتاريخ تأكيد شركة الشحن واكتب المرجع';end if;
 insert into collection_carrier_observations(order_id,amount,observed_at,reference,note,created_by,request_id) values(p_order,p_amount,p_at,left(p_reference,200),left(p_note,1000),auth.uid(),p_request) returning * into v;
 insert into collection_audit(action,ref,location_id,actor,after_data) values('carrier_confirmation',v.id,o.source_location,auth.uid(),to_jsonb(v));return v.id;
end$$;
create function app_collections_period(p_from date,p_to date,p_location text default null) returns jsonb language plpgsql stable security definer set search_path=public as $$begin
 perform need('collect',1);if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then raise exception 'راجع الفترة (حتى سنة)';end if;if p_location is not null then perform need_loc(p_location);end if;
 return (with bounds as(select p_from::timestamp at time zone 'Africa/Cairo' a,(p_to+1)::timestamp at time zone 'Africa/Cairo' b),
 oo as(select o.id,o.order_no,o.placed_at,o.source_location,o.channel,o.name,o.total,o.status,o.sale_id,_ops_collection(o.id) collection from orders o where can_loc(o.source_location) and (p_location is null or o.source_location=p_location)),
 ee as(select e.*,a.name account_name,a.method,a.location_id,a.holder_id,_wf_person(e.created_by) collector,_wf_person(coalesce(a.holder_id,e.created_by)) holder,o.order_no,o.name customer_name from collection_entries e join collection_accounts a on a.id=e.account_id join orders o on o.id=e.order_id,bounds where can_loc(a.location_id) and can_loc(o.source_location) and (p_location is null or a.location_id=p_location) and e.event_at>=a and e.event_at<b),
 pending as(select * from oo where (collection->>'remaining')::numeric>0 or (collection->>'refund_due')::numeric>0),
 period_orders as(select * from oo,bounds where placed_at>=a and placed_at<b or exists(select 1 from ee where order_id=oo.id))
 select jsonb_build_object('from',p_from,'to',p_to,
 'accounts',(select coalesce(jsonb_agg(to_jsonb(a)||jsonb_build_object('holder',case when a.holder_id is not null then _wf_person(a.holder_id) end) order by a.name),'[]') from collection_accounts a where can_loc(a.location_id) and (p_location is null or a.location_id=p_location)),
 'entries',(select coalesce(jsonb_agg(to_jsonb(e) order by event_at desc,id),'[]') from ee e),
 'orders',(select coalesce(jsonb_agg(to_jsonb(o)-'a'-'b' order by placed_at desc),'[]') from period_orders o),
 'outstanding',(select coalesce(jsonb_agg(to_jsonb(o) order by placed_at),'[]') from (select * from pending order by placed_at limit 200) o),
 'totals',jsonb_build_object('receipts',(select coalesce(sum(amount),0) from ee where canceled_at is null and direction='receipt'),'refunds',(select coalesce(sum(amount),0) from ee where canceled_at is null and direction='refund'),'fees',(select coalesce(sum(fee),0) from ee where canceled_at is null),
 'actual_net',(select coalesce(sum(case direction when 'receipt' then amount-fee else -amount end),0) from ee where canceled_at is null),'remaining',(select coalesce(sum((collection->>'remaining')::numeric),0) from pending),'refund_due',(select coalesce(sum((collection->>'refund_due')::numeric),0) from pending),'carrier_held',(select coalesce(sum((collection->>'carrier_held')::numeric),0) from oo),'outstanding_count',(select count(*) from pending)),
 'audit',(select coalesce(jsonb_agg(to_jsonb(x)||jsonb_build_object('actor_name',_wf_person(actor)) order by at desc),'[]') from collection_audit x,bounds where can_loc(x.location_id) and (p_location is null or x.location_id=p_location) and at>=a and at<b)));
end$$;

create function app_collection_people() returns jsonb language plpgsql stable security definer set search_path=public as $$begin perform need('collect',3);return (select coalesce(jsonb_agg(jsonb_build_object('id',p.user_id,'name',_wf_person(p.user_id)) order by p.full_name),'[]') from profiles p where p.active and can_loc(p.location_id));end$$;
create function app_collection_order_get(p_order uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$declare o orders;begin
 perform need('collect',1);select * into o from orders where id=p_order;if not found then raise exception 'الطلب غير موجود';end if;perform need_loc(o.source_location);
 return jsonb_build_object('order',jsonb_build_object('id',o.id,'order_no',o.order_no,'name',o.name,'total',o.total,'status',o.status,'channel',o.channel,'source_location',o.source_location,'collection',_ops_collection(o.id)),
 'accounts',(select coalesce(jsonb_agg(to_jsonb(a)||jsonb_build_object('holder',case when holder_id is not null then _wf_person(holder_id) end) order by name),'[]') from collection_accounts a where can_loc(location_id)),
 'entries',(select coalesce(jsonb_agg(to_jsonb(e)||jsonb_build_object('account_name',a.name,'method',a.method,'collector',_wf_person(e.created_by)) order by event_at desc),'[]') from collection_entries e join collection_accounts a on a.id=e.account_id where order_id=p_order and can_loc(a.location_id)));
end$$;

-- Close reports keep sales separate from money actually held by a particular drawer owner.
create function _ops_close_money(p_from date,p_to date,p_user uuid default null,p_location text default null) returns jsonb language sql stable security definer set search_path=public as $$
 with bounds as(select p_from::timestamp at time zone 'Africa/Cairo' a,(p_to+1)::timestamp at time zone 'Africa/Cairo' b),
 s as(select s.*,_ops_online(s.id) online from posted_sales s,bounds where s.created_at>=a and s.created_at<b and can_loc(s.location_id) and (p_location is null or s.location_id=p_location) and (p_user is null or s.user_id=p_user)),
 r as(select r.*,_ops_online(s.id) online,coalesce(r.pay_method,s.pay_method,'cash') pm from returns r join posted_sales s on s.id=r.sale_id,bounds where r.status='posted' and r.created_at>=a and r.created_at<b and can_loc(r.location_id) and (p_location is null or r.location_id=p_location) and (p_user is null or coalesce(r.user_id,s.user_id)=p_user)),
 e as(select e.*,a.method from collection_entries e join collection_accounts a on a.id=e.account_id join orders o on o.id=e.order_id,bounds where e.canceled_at is null and e.event_at>=a and e.event_at<b and can_loc(a.location_id) and can_loc(o.source_location) and (p_location is null or a.location_id=p_location) and (p_user is null or coalesce(a.holder_id,e.created_by)=p_user)),
 flow as(select coalesce(pay_method,'cash') method,total value from s where not online union all select pm,-total from r where not online union all select method,case direction when 'receipt' then amount-fee else -amount end from e),
 totals as(select coalesce(sum(value) filter(where method='cash'),0) cash,coalesce(sum(value) filter(where method='instapay'),0) insta,coalesce(sum(value) filter(where method='vodafone'),0) voda from flow),
 expenses as(select coalesce(sum(x.amount),0) v from public.expenses x left join collection_accounts ca on ca.id=x.account_id where x.paid_method='cash' and x.expense_date between p_from and p_to and can_loc(x.location_id) and can_loc(coalesce(ca.location_id,x.location_id)) and (p_location is null or coalesce(ca.location_id,x.location_id)=p_location) and (p_user is null or coalesce(ca.holder_id,x.user_id)=p_user))
 select jsonb_build_object('cash',cash,'instapay',insta,'vodafone',voda,'other',insta+voda,'collected',cash+insta+voda,'cash_due',cash-v,'expenses',v,'sales',(select coalesce(sum(total),0) from s)-(select coalesce(sum(total),0) from r),'online_sales',(select coalesce(sum(total),0) from s where online)-(select coalesce(sum(total),0) from r where online),'count',(select count(*) from s),'collection_count',(select count(*) from e)) from totals,expenses
$$;

CREATE OR REPLACE FUNCTION public._ops_bill_legacy(p_kind text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s sales; o orders; boss boolean := coalesce(my_role() = 'manager', false); cu boolean := my_perm('cust') >= 1 or my_perm('sell') >= 2; g numeric; src text; ship numeric; back numeric; rn int; sq int; rq int;
begin
  if my_role() is null then raise exception 'غير مسموح'; end if;
  if p_kind = 'sale' then
    select * into s from sales where id = p_id;
    if not found then raise exception 'الفاتورة مش موجودة'; end if;
    if not (exists(select 1 from fulfillment_tasks t join orders linked_order on linked_order.id=t.order_id where linked_order.sale_id=s.id and (t.assigned_to=auth.uid() or t.dispatched_by=auth.uid())) or ((cu and s.customer_id is not null) or (can_loc(s.location_id) and greatest(my_perm('collect'),my_perm('online_rep'),my_perm('ord'),my_perm('sell'),my_perm('move_ret'),my_perm('review'),my_perm('rep'),my_perm('log')) >= 1))) then
      raise exception 'غير مسموح'; end if;
    select coalesce(sum(qty*price),0), coalesce(sum(qty),0) into g, sq from sale_items where sale_id = s.id;
    select coalesce(sum(total),0), count(*) into back, rn from returns where sale_id = s.id and status = 'posted';
    select coalesce(sum(i.qty),0) into rq from returns r join return_items i on i.return_id = r.id where r.sale_id = s.id and r.status = 'posted';
    select shipping into ship from orders where sale_id = s.id limit 1;
    -- الفواتير القديمة من غير disc_source
    src := case when s.discount_amount > 0 then coalesce(s.disc_source, case when s.level_discount > 0 then 'level' when s.code is not null then 'code' else 'manual' end) end;
    return jsonb_build_object('kind','sale','id',s.id,'no',upper(right(s.id::text,6)),'at',s.created_at,'location_id',s.location_id,'place',(select name from locations where id = s.location_id),
      'pay_method',coalesce(s.pay_method,'cash'),
      'items',(select coalesce(jsonb_agg(jsonb_build_object('product_id',p.id,'name',p.name,'size_label',p.size_label,'image',p.image,'qty',i.qty,'price',i.price,'total',i.qty*i.price) order by p.code),'[]')
        from sale_items i join products p on p.id = i.product_id where i.sale_id = s.id),
      'gifts',_sale_gifts_json(s.id),'subtotal',coalesce(s.subtotal,g),'discount',s.discount_amount,'disc_source',src,'disc_percent',s.discount_pct,'shipping',coalesce(ship,0),'total',s.total,
      'returned',back,'returns',rn,'status',case when s.voided_at is not null then 'voided' when rn = 0 then 'done' when rq >= sq then 'returned' else 'partial' end,
      'employee',s.employee,'seller_code',coalesce(s.seller_code,(select employee_code from profiles where user_id=s.user_id)),'channel',s.channel,'voided_at',s.voided_at,'void_reason',s.void_reason,'disc_by',case when boss and src like 'manual%' then coalesce(_person_json(s.user_id)->>'name', s.employee) end,
      'cust_code',(select code from customers where user_id=coalesce(s.customer_id,(select customer_id from orders where sale_id=s.id limit 1))),'cust_phone',coalesce((select phone from customers where user_id=s.customer_id),(select phone from orders where sale_id=s.id limit 1)),
      'cust_name',coalesce((select name from customers where user_id = s.customer_id),(select name from orders where sale_id = s.id limit 1)));
  elsif p_kind = 'order' then
    select * into o from orders where id = p_id;
    if not found then raise exception 'الطلب مش موجود'; end if;
    if not (exists(select 1 from fulfillment_tasks t where t.order_id=o.id and (t.assigned_to=auth.uid() or t.dispatched_by=auth.uid())) or ((greatest(my_perm('collect'),my_perm('online_rep'),my_perm('ord')) >= 1 and can_loc(o.source_location)) or (cu and o.customer_id is not null))) then raise exception 'غير مسموح'; end if;
    select coalesce(sum(total),0), count(*) into back, rn from returns where sale_id = o.sale_id and status = 'posted';
    return jsonb_build_object('kind','order','id',o.id,'no',o.order_no::text,'at',o.placed_at,'location_id',null,'place',case o.channel when 'site' then 'الموقع' when 'whatsapp' then 'واتساب' else 'ماسنجر' end,
      'pay_method',coalesce((select pay_method from sales where id = o.sale_id),o.pay_method,'cash'),
      'items',(select coalesce(jsonb_agg(jsonb_build_object('product_id',i.product_id,'name',i.name,'size_label',i.size_label,'image',p.image,'qty',i.qty,'price',i.unit_price,'total',i.line_total) order by i.code),'[]')
        from order_items i left join products p on p.id = i.product_id where i.order_id = o.id),
      'gifts',case when exists(select 1 from order_gifts where order_id=o.id) then (select jsonb_agg(jsonb_build_object('product_id',product_id,'name',name,'qty',qty)) from order_gifts where order_id=o.id) when o.gift_product_id is not null or o.gift_name is not null then jsonb_build_array(jsonb_build_object('product_id',o.gift_product_id,'name',coalesce(o.gift_name,(select name from products where id = o.gift_product_id)),'qty',1)) else '[]' end,
      'subtotal',o.subtotal,'discount',o.discount,'disc_source',case when o.discount > 0 then 'code' end,'disc_percent',0,'cashback_used',o.cashback_used,'shipping',o.shipping,'total',o.total,
      'returned',back,'returns',rn,'status',o.status,'employee',coalesce((select employee from sales where id=o.sale_id),case when o.recorded_by is not null then _wf_person(o.recorded_by) end),'seller_code',coalesce((select seller_code from sales where id=o.sale_id),(select employee_code from profiles where user_id=o.recorded_by)),'cust_phone',o.phone,'cust_code',(select code from customers where user_id=o.customer_id),'disc_by',null,'cust_name',o.name);
  end if;
  raise exception 'نوع الفاتورة غير صحيح';
end $function$
;

create or replace function app_bill_get(p_kind text,p_id uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$declare b jsonb;oid uuid;begin
 b:=_ops_bill_legacy(p_kind,p_id);if p_kind='order' then oid:=p_id;else select id into oid from orders where sale_id=p_id;end if;
 return b||jsonb_build_object('collection',case when oid is not null then _ops_collection(oid) end,'order_id',oid,'order_status',(select status from orders where id=oid),'fulfillment',(select jsonb_build_object('assigned_to',assigned_to,'executor',case when dispatched_by is not null then _wf_person(dispatched_by) end,'dispatched_at',dispatched_at,'tracking_url',tracking_url,'tracking_code',tracking_code,'carrier',carrier) from fulfillment_tasks where order_id=oid));
end$$;
CREATE OR REPLACE FUNCTION public.app_my_close(p_from date, p_to date DEFAULT NULL::date, p_user uuid DEFAULT NULL::uuid, p_location text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare boss boolean := coalesce(my_role() = 'manager', false); f date := coalesce(p_from, _cairo_today()); t date := coalesce(p_to, p_from, _cairo_today()); who uuid; a timestamptz; b timestamptz;cm jsonb;
begin
  if my_role() is null or (not boss and p_user is distinct from null and p_user <> auth.uid()) then raise exception 'غير مسموح'; end if;
  if p_location is not null then perform need_loc(p_location);end if;
  who := case when boss then p_user else auth.uid() end;
  if t < f then raise exception 'نهاية المدة لازم تكون بعد بدايتها'; end if;
  if t - f > 91 then raise exception 'أقصى مدة 92 يوم'; end if;
  a := f::timestamp at time zone 'Africa/Cairo'; b := (t+1)::timestamp at time zone 'Africa/Cairo';
  cm:=_ops_close_money(f,t,who,p_location);
  return (with s as (select x.*, coalesce(x.pay_method,'cash') pm from public.posted_sales x where x.created_at >= a and x.created_at < b
      and can_loc(x.location_id) and (who is null or x.user_id = who) and (p_location is null or x.location_id = p_location)),
    rt as (select x.total, coalesce(x.pay_method, z.pay_method, 'cash') pm from returns x left join public.posted_sales z on z.id = x.sale_id
      where x.status = 'posted' and x.created_at >= a and x.created_at < b and (who is null or coalesce(x.user_id, z.user_id) = who)
        and can_loc(coalesce(x.location_id,z.location_id)) and (p_location is null or coalesce(x.location_id, z.location_id) = p_location)),
    t1 as (select count(*) n, coalesce(sum(total) filter (where pm = 'cash'),0) cash, coalesce(sum(total) filter (where pm <> 'cash'),0) oth, coalesce(sum(discount_amount),0) disc from s),
    r1 as (select count(*) n, coalesce(sum(total),0) total, coalesce(sum(total) filter (where pm = 'cash'),0) cash from rt),
    e1 as (select coalesce(sum(amount),0) v from expenses where expense_date between f and t and (who is null or user_id = who) and (p_location is null or location_id = p_location)),
    si as (select s.id, s.customer_id, i.product_id, i.qty, i.price from s join sale_items i on i.sale_id = s.id)
    select jsonb_build_object('from',f,'to',t,'total',cm->'sales','cash',cm->'cash','other',cm->'other','collected',cm->'collected','online_sales',cm->'online_sales','pay_basis','actual','collection_count',cm->'collection_count','count',t1.n,'discount',t1.disc,
      'returns',jsonb_build_object('count',r1.n,'total',r1.total,'cash',r1.cash),'expenses',cm->'expenses','cash_due',cm->'cash_due',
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
end $function$
;


alter function _day_close(text,date,boolean) rename to _ops_day_close_legacy;
create function _day_close(p_loc text,p_day date,p_names boolean) returns jsonb language plpgsql stable security definer set search_path=public as $$declare d jsonb;c jsonb;begin
 if my_role() is null then raise exception 'غير مسموح';end if;perform need_loc(p_loc);d:=_ops_day_close_legacy(p_loc,p_day,p_names);c:=_ops_close_money(p_day,p_day,null,p_loc);
 return d||jsonb_build_object('all_expenses_total',d->'expenses_total','expenses_total',c->'expenses','sales_total',c->'sales','online_sales',c->'online_sales','collected',c->'collected','collection_count',c->'collection_count','pay_basis','actual','pay',jsonb_build_object('cash',c->'cash','instapay',c->'instapay','vodafone',c->'vodafone'),'expected_cash',c->'cash_due');
end$$;
create or replace function _pages() returns text[] language sql immutable as $$select array['sell','ord','move_recv','move_issue','move_ret','stock','all','prod','review','sup','cust','revs','fb','dispatch_plan','online_rep','costs','branch_fin','collect','valuation','prints','work','exp','wd','rep','log','people','jobs','zones','set','notif','disc']$$;
do $$declare r record;begin for r in select p.oid::regprocedure sig,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (p.proname like '\_ops\_%' escape '\' or p.proname like 'app_collection%' or p.proname in('app_collections_period','app_bill_get','app_my_close')) loop execute 'revoke all on function '||r.sig||' from public,anon,authenticated';if r.proname like 'app_%' then execute 'grant execute on function '||r.sig||' to authenticated';end if;end loop;end$$;
notify pgrst,'reload schema';
commit;
