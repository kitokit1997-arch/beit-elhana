-- Coordinated stock fulfillment and unified online orders.
-- Created with supabase migration new; developed and tested against an isolated schema copy.
begin;
set local lock_timeout='5s';

alter table public.orders add column if not exists phone_alt text,
 add column if not exists source_location text not null default 'main' references public.locations(id),
 add column if not exists recorded_by uuid,
 add column if not exists dispatched_at timestamptz,
 add column if not exists dispatched_by uuid,
 add column if not exists tracking_url text,
 add column if not exists tracking_code text,
 add column if not exists carrier text,
 add column if not exists pay_method text not null default 'cash' check(pay_method in ('cash','instapay','vodafone'));
create sequence if not exists public.fulfillment_no_seq;
create table public.fulfillment_config(
 singleton boolean primary key default true check(singleton),
 warehouse text not null references public.locations(id),
 default_assignee uuid references public.profiles(user_id));
insert into public.fulfillment_config(singleton,warehouse) values(true,'main');
create table public.fulfillment_tasks(
 id uuid primary key default gen_random_uuid(),
 task_no bigint not null unique default nextval('public.fulfillment_no_seq'),
 kind text not null check(kind in ('transfer','order')),
 order_id uuid unique references public.orders(id),
 from_location text not null references public.locations(id),
 to_location text references public.locations(id),
 created_by uuid references public.profiles(user_id),
 assigned_to uuid references public.profiles(user_id),
 state text not null default 'queued' check(state in ('queued','partial','dispatched','corrected','cancelled')),
 stock_ref uuid not null unique default gen_random_uuid(),
 note text,tracking_url text,tracking_code text,carrier text,
 created_at timestamptz not null default now(),
 dispatched_at timestamptz,dispatched_by uuid,
 cancelled_at timestamptz,cancelled_by uuid,
 check((kind='order')=(order_id is not null)),
 check(kind<>'transfer' or (to_location is not null and to_location<>from_location)));
create table public.fulfillment_items(
 id uuid primary key default gen_random_uuid(),
 task_id uuid not null references public.fulfillment_tasks(id),
 product_id uuid not null references public.products(id),
 gift boolean not null default false,
 requested_qty integer not null check(requested_qty>0),
 dispatched_qty integer not null default 0 check(dispatched_qty>=0),
 name text not null,size_label text,unit_price numeric not null default 0,
 dispatched_at timestamptz,dispatched_by uuid,
 unique(task_id,product_id,gift));
create table public.fulfillment_parts(
 item_id uuid not null references public.fulfillment_items(id),
 product_id uuid not null references public.products(id),
 qty integer not null check(qty>0),primary key(item_id,product_id));
create table public.fulfillment_events(
 id uuid primary key default gen_random_uuid(),task_id uuid not null references public.fulfillment_tasks(id),
 action text not null,actor uuid,at timestamptz not null default now(),request_id uuid unique,payload jsonb not null default '{}');
create table public.order_gifts(
 order_id uuid not null references public.orders(id),product_id uuid not null references public.products(id),
 qty integer not null check(qty>0),name text not null,primary key(order_id,product_id));
create index fulfillment_assignee_state on public.fulfillment_tasks(assigned_to,state,created_at desc);
create index fulfillment_source on public.fulfillment_tasks(from_location,created_at desc);
create index fulfillment_events_task on public.fulfillment_events(task_id,at);
create index orders_source_date on public.orders(channel,placed_at);

do $$declare t text;begin
 foreach t in array array['fulfillment_config','fulfillment_tasks','fulfillment_items','fulfillment_parts','fulfillment_events','order_gifts'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
 end loop;
end$$;

create function public._wf_allowed(t public.fulfillment_tasks, editing boolean default false) returns boolean
language sql stable security definer set search_path=public as $$
 select coalesce(my_role() is not null and ((not editing and t.assigned_to=auth.uid()) or
   (can_loc(t.from_location) and my_perm(case when t.kind='order' then 'ord' else 'dispatch_plan' end)>=case when editing then 2 else 1 end)),false)
$$;
create function public._wf_person(u uuid) returns text
language sql stable security definer set search_path=public as $$select coalesce(_person_json(u)->>'name','الموقع')$$;
create function public._wf_notify(t uuid,u uuid,title text,body text) returns void
language plpgsql security definer set search_path=public as $$begin
 if u is null then return;end if;
 -- Targeted in-app messages never enter the external WhatsApp queue.
 insert into notifications(kind,topic,title,body,ref,target_user,audience,actor_user_id,actor_name,channel)
 values('fulfillment','fulfillment',title,body,t,u,'user',auth.uid(),_wf_person(auth.uid()),'inapp');
end$$;
create function public._wf_add_item(t uuid,p uuid,q integer,g boolean default false,pr numeric default null) returns void
language plpgsql security definer set search_path=public as $$
declare i uuid;v products;
begin
 select * into v from products where id=p;
 if not found or q is null or q<=0 or q>100000 then raise exception 'الصنف أو الكمية غير صحيحة';end if;
 insert into fulfillment_items(task_id,product_id,gift,requested_qty,name,size_label,unit_price)
 values(t,p,g,q,v.name,v.size_label,coalesce(pr,case when g then 0 else v.price end,0)) returning id into i;
 if exists(select 1 from bundles where product_id=p) then
  insert into fulfillment_parts(item_id,product_id,qty) select i,product_id,qty from bundle_items where bundle_id=p;
  if not found then raise exception 'العرض ليس له مكونات مسجلة';end if;
 else insert into fulfillment_parts values(i,p,1);end if;
end$$;
create function public._wf_order_task(p_order uuid,p_assignee uuid default null) returns uuid
language plpgsql security definer set search_path=public as $$
declare o orders;t uuid;c fulfillment_config;x record;
begin
 select * into o from orders where id=p_order for update;
 if not found or o.status in ('delivered','cancelled','returned') then raise exception 'الطلب غير قابل للتجهيز';end if;
 select id into t from fulfillment_tasks where order_id=p_order;
 if found then return t;end if;
 select * into c from fulfillment_config where singleton;
 insert into fulfillment_tasks(kind,order_id,from_location,created_by,assigned_to,note,tracking_url,tracking_code,carrier)
 values('order',o.id,o.source_location,o.recorded_by,
  coalesce(p_assignee,case when exists(select 1 from profiles where user_id=c.default_assignee and active) then c.default_assignee end),
  o.note,o.tracking_url,o.tracking_code,o.carrier) returning id into t;
 for x in select * from order_items where order_id=o.id order by product_id loop perform _wf_add_item(t,x.product_id,x.qty,false,x.unit_price);end loop;
 for x in select * from order_gifts where order_id=o.id order by product_id loop perform _wf_add_item(t,x.product_id,x.qty,true,0);end loop;
 if o.gift_product_id is not null and not exists(select 1 from order_gifts where order_id=o.id) then perform _wf_add_item(t,o.gift_product_id,1,true,0);end if;
 if not exists(select 1 from fulfillment_items where task_id=t) then raise exception 'الطلب بدون أصناف';end if;
 insert into fulfillment_events(task_id,action,actor,payload) values(t,'created',o.recorded_by,jsonb_build_object('order',o.id,'channel',o.channel));
 perform _wf_notify(t,(select assigned_to from fulfillment_tasks where id=t),'طلب أونلاين للتجهيز #'||o.order_no,'طلب جديد من '||o.channel||' — لم يتحرك المخزون.');
 return t;
end$$;

create function public.app_fulfillment_people() returns jsonb
language plpgsql stable security definer set search_path=public as $$begin
 if greatest(my_perm('dispatch_plan'),my_perm('ord'))<2 then raise exception 'غير مسموح';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',p.user_id,'name',_wf_person(p.user_id),'code',p.employee_code,'job',j.name) order by p.username),'[]')
 from profiles p left join jobs j on j.key=p.job where p.active);
end$$;
create function public.app_fulfillment_config(p jsonb default null) returns jsonb
language plpgsql security definer set search_path=public as $$declare c fulfillment_config;u uuid;l text;begin
 if greatest(my_perm('dispatch_plan'),my_perm('ord'))<1 then raise exception 'غير مسموح';end if;
 if p is not null then
  perform need('dispatch_plan',3);l:=p->>'warehouse';u:=nullif(p->>'assignee','')::uuid;perform need_loc(l);
  if not exists(select 1 from locations where id=l and not closed) then raise exception 'المخزن غير متاح';end if;
  if u is not null and not exists(select 1 from profiles where user_id=u and active) then raise exception 'الموظف غير متاح';end if;
  update fulfillment_config set warehouse=l,default_assignee=u where singleton;
 end if;
 select * into c from fulfillment_config where singleton;
 return jsonb_build_object('warehouse',c.warehouse,'assignee',c.default_assignee);
end$$;
create function public.app_transfer_plan(p_from text,p_to text,p_assignee uuid,p_items jsonb,p_note text,p_request uuid) returns uuid
language plpgsql security definer set search_path=public as $$
declare t fulfillment_tasks;x record;
begin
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
end$$;

create function public.app_online_order_create(p jsonb,p_items jsonb,p_gifts jsonb,p_assignee uuid,p_request uuid) returns uuid
language plpgsql security definer set search_path=public as $$
declare o orders;cfg fulfillment_config;x record;v products;t uuid;ph text:=site_phone_norm(p->>'phone');alt text:=nullif(site_phone_norm(p->>'phone_alt'),'');
 cust uuid;ship numeric:=(p->>'shipping')::numeric;disc numeric:=coalesce((p->>'discount')::numeric,0);sub numeric:=0;ch text:=p->>'channel';loc text;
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
 insert into orders(customer_id,name,phone,phone_alt,governorate,address,note,status,channel,request_id,recorded_by,source_location,pay_method,confirmed_at,confirmed_by)
 values(cust,left(trim(p->>'name'),100),ph,alt,p->>'governorate',left(trim(p->>'address'),500),left(p->>'note',1000),'confirmed',ch,p_request,auth.uid(),loc,coalesce(p->>'pay_method','cash'),now(),auth.uid()) returning * into o;
 for x in select * from _items(p_items) order by product_id loop
  select * into v from products where id=x.product_id and active;
  if not found or v.price is null or v.price<0 then raise exception 'صنف غير متاح أو بدون سعر';end if;
  insert into order_items values(o.id,v.id,v.code,v.name,v.size_label,x.qty,v.price,x.qty*v.price);sub:=sub+x.qty*v.price;
 end loop;
 if disc>sub then raise exception 'الخصم أكبر من قيمة المنتجات';end if;
 for x in select * from _items(coalesce(p_gifts,'[]')) order by product_id loop
  select * into v from products where id=x.product_id and active;
  if not found or exists(select 1 from bundles where product_id=v.id) then raise exception 'هدية غير متاحة';end if;
  insert into order_gifts values(o.id,v.id,x.qty,v.name||coalesce(' '||v.size_label,''));
 end loop;
 if p ? 'expected_total' and (p->>'expected_total')::numeric is distinct from round(sub+ship-disc,2) then raise exception 'الأسعار اتغيرت؛ حدّث الكتالوج وراجع الإجمالي قبل الحفظ';end if;
 update orders set subtotal=sub,shipping=ship,discount=disc,total=round(sub+ship-disc,2) where id=o.id;
 t:=_wf_order_task(o.id,p_assignee);
 return o.id;
end$$;

create function public._wf_book_order(p_order uuid) returns uuid
language plpgsql security definer set search_path=public as $$
declare o orders;t fulfillment_tasks;sid uuid;x record;who uuid;
begin
 select * into o from orders where id=p_order for update;
 if o.sale_id is not null then return o.sale_id;end if;
 select * into t from fulfillment_tasks where order_id=o.id for update;
 if t.state<>'dispatched' then raise exception 'لم يكتمل صرف الطلب';end if;
 sid:=t.stock_ref;who:=coalesce(o.recorded_by,t.dispatched_by);
 -- Stock was moved by the assigned worker; posting the financial invoice never moves it again.
 insert into sales(id,location_id,user_id,employee,total,subtotal,discount_amount,pay_method,channel)
 values(sid,t.from_location,who,_wf_person(who),o.total,o.subtotal,o.discount,o.pay_method,
  case when o.channel='site' then 'website' else o.channel end);
 for x in select * from fulfillment_items where task_id=t.id and not gift order by product_id loop
  insert into sale_items(sale_id,product_id,qty,price) values(sid,x.product_id,x.dispatched_qty,x.unit_price);
  if exists(select 1 from bundles where product_id=x.product_id) then
   -- Replace only the just-created automatic bundle snapshot, before the invoice is committed.
   delete from sale_item_parts where sale_id=sid and bundle_id=x.product_id;
   insert into sale_item_parts(sale_id,bundle_id,product_id,qty) select sid,x.product_id,product_id,qty from fulfillment_parts where item_id=x.id;
  end if;
 end loop;
 insert into sale_gifts(sale_id,product_id,qty,name,user_id)
 select sid,product_id,dispatched_qty,name||coalesce(' '||size_label,''),who from fulfillment_items where task_id=t.id and gift;
 update orders set sale_id=sid,status='out_for_delivery',dispatched_at=t.dispatched_at,dispatched_by=t.dispatched_by where id=o.id;
 return sid;
end$$;

create function public.app_fulfillment_assign(p_task uuid,p_user uuid) returns void
language plpgsql security definer set search_path=public as $$declare t fulfillment_tasks;begin
 select * into t from fulfillment_tasks where id=p_task for update;
 if not found or not _wf_allowed(t,true) then raise exception 'غير مسموح';end if;
 if t.state not in ('queued','partial') then raise exception 'التكليف مقفول';end if;
 if not exists(select 1 from profiles where user_id=p_user and active) then raise exception 'الموظف غير متاح';end if;
 update fulfillment_tasks set assigned_to=p_user where id=t.id;
 if t.assigned_to is not null and t.assigned_to<>p_user then perform _wf_notify(t.id,t.assigned_to,'تم تغيير المكلف بالتكليف #'||t.task_no,'راجع التكليفات الحالية؛ التنفيذ أصبح للموظف الجديد.');end if;
 insert into fulfillment_events(task_id,action,actor,payload) values(t.id,'assigned',auth.uid(),jsonb_build_object('from',t.assigned_to,'to',p_user));
 perform _wf_notify(t.id,p_user,'تكليف تجهيز #'||t.task_no,'تم إسناد التكليف إليك. راجع الأصناف وأكد الصرف الفعلي.');
end$$;
create function public.app_order_assign(p_order uuid,p_user uuid) returns uuid
language plpgsql security definer set search_path=public as $$declare o orders;t uuid;begin
 perform need('ord',2);select * into o from orders where id=p_order for update;
 if not found then raise exception 'الطلب غير موجود';end if;perform need_loc(o.source_location);
 if o.status='out_for_delivery' and o.sale_id is null then
  update orders set status='confirmed' where id=o.id;
 end if;
 select id into t from fulfillment_tasks where order_id=p_order;
 if t is null then t:=_wf_order_task(p_order,p_user);else perform app_fulfillment_assign(t,p_user);end if;return t;
end$$;

create function public.app_fulfillment_dispatch(p_task uuid,p_items jsonb,p_request uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare t fulfillment_tasks;o orders;e fulfillment_events;line fulfillment_items;v jsonb;pid uuid;q integer;x record;all_done boolean;sid uuid;
begin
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
  if not found or q is null or q<=0 or q>line.requested_qty-line.dispatched_qty then raise exception 'راجع كمية الصنف المنصرف';end if;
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
end$$;

create function public.app_fulfillment_tracking(p_task uuid,p_url text,p_code text,p_carrier text) returns void
language plpgsql security definer set search_path=public as $$declare t fulfillment_tasks;u text:=nullif(trim(coalesce(p_url,'')),'');begin
 select * into t from fulfillment_tasks where id=p_task;
 if not found or not (_wf_allowed(t,true) or (my_role() is not null and t.assigned_to=auth.uid())) then raise exception 'غير مسموح';end if;
 if t.order_id is not null then perform 1 from orders where id=t.order_id for update;end if;
 select * into t from fulfillment_tasks where id=p_task for update;
 if not (_wf_allowed(t,true) or (my_role() is not null and t.assigned_to=auth.uid())) then raise exception 'غير مسموح';end if;
 if u is not null and (u!~*'^https?://[^[:space:]]+$' or length(u)>2000) then raise exception 'رابط التتبع لازم يبدأ بـ https:// أو http://';end if;
 update fulfillment_tasks set tracking_url=u,tracking_code=left(nullif(trim(p_code),''),200),carrier=left(nullif(trim(p_carrier),''),100) where id=t.id;
 if t.order_id is not null then update orders set tracking_url=u,tracking_code=left(nullif(trim(p_code),''),200),carrier=left(nullif(trim(p_carrier),''),100) where id=t.order_id;end if;
 insert into fulfillment_events(task_id,action,actor,payload) values(t.id,'tracking',auth.uid(),jsonb_build_object('url',u,'code',p_code,'carrier',p_carrier));
end$$;

create function public.app_transfer_correct(p_task uuid,p_item uuid,p_qty integer,p_reason text,p_request uuid) returns void
language plpgsql security definer set search_path=public as $$declare t fulfillment_tasks;i fulfillment_items;delta integer;x record;e fulfillment_events;begin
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
   perform _move(t.from_location,x.product_id,-delta*x.qty,'adjust',t.id,'تصحيح تكليف #'||t.task_no||': '||left(p_reason,500),false,my_name());
   perform _move(t.to_location,x.product_id,delta*x.qty,'adjust',t.id,'تصحيح تكليف #'||t.task_no||': '||left(p_reason,500),false,my_name());
  end if;
 end loop;
 update fulfillment_items set dispatched_qty=p_qty where id=i.id;
 update fulfillment_tasks set state=case when state='cancelled' then state else 'corrected' end where id=t.id;
 insert into fulfillment_events(task_id,action,actor,request_id,payload) values(t.id,'corrected',auth.uid(),p_request,jsonb_build_object('item_id',i.id,'before',i.dispatched_qty,'after',p_qty,'reason',left(p_reason,500)));
 perform _wf_notify(t.id,t.assigned_to,'تصحيح صرف #'||t.task_no,_wf_person(auth.uid())||' صحح '||i.name||' من '||i.dispatched_qty||' إلى '||p_qty);
end$$;
create function public.app_transfer_close(p_task uuid,p_reason text) returns void
language plpgsql security definer set search_path=public as $$declare t fulfillment_tasks;begin
 perform need('dispatch_plan',2);select * into t from fulfillment_tasks where id=p_task for update;
 if not found or t.kind<>'transfer' then raise exception 'التكليف غير موجود';end if;perform need_loc(t.from_location);
 if t.state='cancelled' then return;end if;
 if t.state not in ('queued','partial') or length(trim(coalesce(p_reason,'')))<3 then raise exception 'راجع الحالة واكتب سبب إلغاء المتبقي';end if;
 update fulfillment_tasks set state='cancelled',cancelled_at=now(),cancelled_by=auth.uid() where id=t.id;
 insert into fulfillment_events(task_id,action,actor,payload) values(t.id,'cancelled_remaining',auth.uid(),jsonb_build_object('reason',p_reason));
 perform _wf_notify(t.id,t.assigned_to,'اتقفل التكليف #'||t.task_no,'اتلغى المتبقي فقط؛ الكميات التي صُرفت ما زالت مسجلة.');
end$$;

create function public._wf_task_json(t fulfillment_tasks,p_details boolean default false) returns jsonb
language sql stable security definer set search_path=public as $$
 select to_jsonb(t)||jsonb_build_object('creator',_wf_person(t.created_by),'assignee',case when t.assigned_to is not null then _wf_person(t.assigned_to) end,
 'from_name',(select name from locations where id=t.from_location),'to_name',(select name from locations where id=t.to_location),
 'can_plan',_wf_allowed(t,true),'can_execute',t.assigned_to=auth.uid() and t.state in('queued','partial'),
 'can_correct',t.kind='transfer' and my_perm('dispatch_plan')>=3 and can_loc(t.from_location),
 'order',(select jsonb_build_object('id',o.id,'number',o.order_no,'channel',o.channel,'name',o.name,'phone',o.phone,'phone_alt',o.phone_alt,
  'governorate',o.governorate,'address',o.address,'subtotal',o.subtotal,'discount',o.discount,'shipping',o.shipping,'total',o.total,'status',o.status,'sale_id',o.sale_id,'note',o.note) from orders o where o.id=t.order_id),
 'items',(select coalesce(jsonb_agg(to_jsonb(i)||jsonb_build_object('code',p.code,'image',p.image,'executor',case when i.dispatched_by is not null then _wf_person(i.dispatched_by) end,
  'available',(select min(floor(coalesce(s.qty,0)::numeric/f.qty)) from fulfillment_parts f left join stock s on s.product_id=f.product_id and s.location_id=t.from_location where f.item_id=i.id)) order by i.gift,i.name),'[]') from fulfillment_items i join products p on p.id=i.product_id where i.task_id=t.id),
 'events',case when p_details then (select coalesce(jsonb_agg(to_jsonb(e)||jsonb_build_object('actor_name',_wf_person(e.actor)) order by at desc),'[]') from fulfillment_events e where task_id=t.id) else '[]' end)
$$;
create function public.app_fulfillment_list(p_mine boolean default true,p_kind text default null) returns jsonb
language plpgsql stable security definer set search_path=public as $$begin
 if my_role() is null then raise exception 'غير مسموح';end if;
 return (select coalesce(jsonb_agg(_wf_task_json(t) order by t.created_at desc),'[]') from fulfillment_tasks t where _wf_allowed(t) and (not p_mine or t.assigned_to=auth.uid()) and (p_kind is null or t.kind=p_kind));
end$$;
create function public.app_fulfillment_get(p_task uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$declare t fulfillment_tasks;begin
 select * into t from fulfillment_tasks where id=p_task;
 if not found or not _wf_allowed(t) then raise exception 'غير مسموح';end if;return _wf_task_json(t,true);
end$$;
create function public.app_online_list() returns jsonb
language plpgsql stable security definer set search_path=public as $$begin
 perform need('ord',1);
 return (select coalesce(jsonb_agg(to_jsonb(o)||jsonb_build_object('recorder',case when o.recorded_by is not null then _wf_person(o.recorded_by) else 'الموقع' end,
  'task',case when t.id is not null then _wf_task_json(t) end,
  'items',(select coalesce(jsonb_agg(to_jsonb(i) order by i.code),'[]') from order_items i where order_id=o.id),
  'gifts',case when exists(select 1 from order_gifts where order_id=o.id) then (select jsonb_agg(to_jsonb(g)) from order_gifts g where order_id=o.id)
    when o.gift_product_id is not null then jsonb_build_array(jsonb_build_object('product_id',o.gift_product_id,'name',o.gift_name,'qty',1)) else '[]' end) order by o.placed_at desc),'[]')
 from orders o left join fulfillment_tasks t on t.order_id=o.id where can_loc(o.source_location));
end$$;
create function public.app_online_report(p_from date,p_to date,p_channel text default null) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
 if greatest(my_perm('online_rep'),my_perm('rep'))<1 then raise exception 'غير مسموح';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then raise exception 'اختار فترة لا تزيد عن سنة';end if;
 if p_channel is not null and p_channel not in('site','whatsapp','facebook') then raise exception 'مصدر غير صحيح';end if;
 return (with r as(select p_from::timestamp at time zone 'Africa/Cairo' a,(p_to+1)::timestamp at time zone 'Africa/Cairo' b),
 o as(select x.* from orders x,r where x.placed_at>=r.a and x.placed_at<r.b and can_loc(x.source_location) and (p_channel is null or x.channel=p_channel)),
 sale0 as(select s.*,coalesce((select channel from orders where sale_id=s.id limit 1),case when s.channel='website' then 'site' else s.channel end) src,
  (select order_no from orders where sale_id=s.id limit 1) order_no,
  (select name from orders where sale_id=s.id limit 1) customer_name,
  coalesce((select shipping from orders where sale_id=s.id limit 1),0) shipping,
  (select status from orders where sale_id=s.id limit 1) order_status
  from posted_sales s where can_loc(s.location_id)),
 s as(select x.* from sale0 x,r where x.src in('site','whatsapp','facebook') and x.created_at>=r.a and x.created_at<r.b and (p_channel is null or x.src=p_channel)),
 rt as(select x.*,s.src from returns x join sale0 s on s.id=x.sale_id,r where x.status='posted' and x.created_at>=r.a and x.created_at<r.b and s.src in('site','whatsapp','facebook') and (p_channel is null or s.src=p_channel)),
 ch as(select unnest(array['site','whatsapp','facebook']) src),
 stats as(select c.src channel,
  (select count(*) from o where channel=c.src) orders_count,
  (select coalesce(sum(total),0) from o where channel=c.src and status<>'cancelled') recorded_total,
  (select coalesce(sum(total),0) from o where channel=c.src and status in('new','confirmed')) awaiting_total,
  (select count(*) from o where channel=c.src and status='out_for_delivery') shipped_count,
  (select count(*) from o where channel=c.src and status='delivered') delivered_count,
  (select count(*) from o where channel=c.src and status='cancelled') cancelled_count,
  (select count(*) from s where src=c.src) sales_count,
  (select coalesce(sum(total),0) from s where src=c.src) sales_total,
  (select coalesce(sum(discount_amount),0) from s where src=c.src) discount_total,
  (select coalesce(sum(shipping),0) from s where src=c.src) shipping_total,
  (select coalesce(sum(total),0) from rt where src=c.src) returns_total from ch c where p_channel is null or c.src=p_channel)
 select jsonb_build_object('from',p_from,'to',p_to,'channels',(select jsonb_agg(to_jsonb(stats)||jsonb_build_object('net_sales',sales_total-returns_total)) from stats),
  'totals',(select jsonb_build_object('orders_count',sum(orders_count),'recorded_total',sum(recorded_total),'awaiting_total',sum(awaiting_total),
   'shipped_count',sum(shipped_count),'delivered_count',sum(delivered_count),'cancelled_count',sum(cancelled_count),'sales_count',sum(sales_count),'sales_total',sum(sales_total),'returns_total',sum(returns_total),'net_sales',sum(sales_total-returns_total),'discount_total',sum(discount_total),'shipping_total',sum(shipping_total)) from stats),
  'orders',(select coalesce(jsonb_agg(to_jsonb(o) order by placed_at desc),'[]') from o),
  'sales',(select coalesce(jsonb_agg(to_jsonb(s) order by created_at desc),'[]') from s),
  'returns',(select coalesce(jsonb_agg(to_jsonb(rt) order by created_at desc),'[]') from rt)));
end$$;

-- Explicit physical receipt is required before canceling any already-dispatched online stock.
create function public.app_online_cancel(p_order uuid,p_reason text,p_received_back boolean,p_request uuid) returns void
language plpgsql security definer set search_path=public as $$declare o orders;t fulfillment_tasks;has_out boolean;begin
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
end$$;

create function public._wf_reverse_order_rewards(p_order uuid) returns void
language plpgsql security definer set search_path=public as $$declare o orders;bal numeric;dp numeric;dc numeric;begin
 select * into o from orders where id=p_order for update;
 if not found or o.status='cancelled' or o.customer_id is null then return;end if;
 dp:=-coalesce(o.points_earned,0);dc:=coalesce(o.cashback_used,0)-coalesce(o.cashback_earned,0);
 if dp=0 and dc=0 then return;end if;
 update customers set points_lifetime=greatest(points_lifetime+dp,0),cashback_balance=greatest(cashback_balance+dc,0),updated_at=now() where user_id=o.customer_id returning cashback_balance into bal;
 insert into cashback_ledger(customer_id,order_id,kind,amount,points,balance_after,note) values(o.customer_id,o.id,'reverse',dc,dp,coalesce(bal,0),'إلغاء فاتورة طلب #'||o.order_no);
end$$;

CREATE OR REPLACE FUNCTION public._wf_order_cancel_legacy(p_order uuid, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o orders; bal numeric;
begin
  perform need('ord',2);
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if o.status = 'delivered' then raise exception 'الطلب اتسلم - استخدم مرتجع'; end if;
  if o.status = 'cancelled' then return; end if;
  if o.cashback_used > 0 and o.customer_id is not null then
    select cashback_balance into bal from customers where user_id = o.customer_id for update;
    insert into cashback_ledger(customer_id, order_id, kind, amount, points, balance_after, note)
    values (o.customer_id, p_order, 'reverse', o.cashback_used, 0, coalesce(bal,0)+o.cashback_used, 'إلغاء طلب #'||o.order_no||coalesce(' - '||p_reason,''));
    update customers set cashback_balance = coalesce(bal,0)+o.cashback_used, updated_at=now() where user_id = o.customer_id;
  end if;
  update orders set status='cancelled', cancelled_at=now(), cancelled_by=auth.uid(), note = coalesce(note,'')||case when p_reason is null then '' else ' | إلغاء: '||p_reason end where id = p_order;
end $function$;

CREATE OR REPLACE FUNCTION public._pages()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  select array['sell','ord','move_recv','move_issue','move_ret','stock','all','prod','review','sup','cust','revs','fb',
    'dispatch_plan','online_rep','exp','wd','rep','log','people','jobs','zones','set','notif','disc']
$function$;

CREATE OR REPLACE FUNCTION public._topics()
 RETURNS TABLE(topic text, title text, hint text, def boolean, sort integer)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  values ('fulfillment','تكليفات التجهيز والصرف','الطلبات والتحويلات المكلف بها وتأكيد تنفيذها',true,0), ('receive','استلام بضاعة','لما حد يستلم بضاعة في أي مكان',true,1),
    ('issue','صرف بضاعة','لما بضاعة تتنقل من مكان لمكان',false,2),
    ('return','مرتجع','لما عميل يرجّع حاجة',false,3),
    ('withdrawal','مسحوبات','لما موظف ياخد منتجات',true,4),
    ('daily_sales','مبيعات اليوم','رسالة واحدة كل ليلة بمبيعات كل فرع',true,5),
    ('sale','كل بيعة','إشعار مع كل فاتورة',false,6),
    ('expense','مصروف','لما يتسجل مصروف',false,7),
    ('low_stock','صنف قرّب يخلص','لما رصيد صنف يوصل ٣ أو أقل',false,8),
    ('balance_edit','تعديل رصيد','لما حد يغيّر رصيد بالجرد',false,9),
    ('sale_edit','تعديل فاتورة','لما فاتورة تتعدل أو تتمسح',false,10),
    ('site_order','طلب من الموقع','طلب جديد أو تأكيد طلب',true,11),
    ('feedback','شكوى أو اقتراح','لما عميل يبعت رسالة',false,12),
    ('signup','عميل جديد','لما حد يفتح حساب على الموقع',false,13)
$function$;

CREATE OR REPLACE FUNCTION public.app_notifs(p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, at timestamp with time zone, kind text, topic text, title text, body text, location_id text, actor text, read boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare ls text[] := my_locs(); al boolean := my_all_locs();
begin
  if my_role() is null then raise exception 'غير مسموح';end if;
  return query select n.id, n.created_at, n.kind, n.topic, n.title, n.body, n.location_id, n.actor_name, r.user_id is not null
    from notifications n left join _topics() t on t.topic = n.topic
      left join notif_prefs f on f.user_id = auth.uid() and f.topic = n.topic
      left join notif_reads r on r.user_id = auth.uid() and r.notification_id = n.id
    where (n.target_user = auth.uid() or (n.target_user is null and my_perm('notif')>=1 and (n.location_id = any(ls) or (n.location_id is null and al))))
      and coalesce(f."on", t.def, true)
    order by n.created_at desc limit least(greatest(coalesce(p_limit,50),1),200);
end $function$;

CREATE OR REPLACE FUNCTION public.app_notif_seen(p_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare ls text[] := my_locs(); al boolean := my_all_locs();
begin
  if my_role() is null then raise exception 'غير مسموح';end if;
  insert into notif_reads(user_id, notification_id)
    select auth.uid(), n.id from notifications n where (p_ids is null or n.id = any(p_ids))
      and (n.target_user = auth.uid() or (n.target_user is null and my_perm('notif')>=1 and (n.location_id = any(ls) or (n.location_id is null and al))))
    on conflict do nothing;
end $function$;

CREATE OR REPLACE FUNCTION public.app_notif_prefs()
 RETURNS TABLE(topic text, title text, hint text, "on" boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  if my_role() is null then raise exception 'غير مسموح';end if;
  return query select t.topic, t.title, t.hint, coalesce(f."on", t.def) from _topics() t
    left join notif_prefs f on f.user_id = auth.uid() and f.topic = t.topic where my_perm('notif')>=1 or t.topic='fulfillment' order by t.sort;
end $function$;

CREATE OR REPLACE FUNCTION public.app_notif_pref_set(p_topic text, p_on boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if my_role() is null then raise exception 'غير مسموح';end if;
  if my_perm('notif')<1 and p_topic<>'fulfillment' then raise exception 'غير مسموح';end if;
  if p_on is null or not exists(select 1 from _topics() t where t.topic = p_topic) then raise exception 'نوع الإشعار غير صحيح'; end if;
  insert into notif_prefs values (auth.uid(), p_topic, p_on) on conflict (user_id, topic) do update set "on" = excluded."on";
end $function$;

CREATE OR REPLACE FUNCTION public.site_guard_order_item_price()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p record;
begin
  if exists(select 1 from products where id=new.product_id and (not active or (not site_visible and exists(select 1 from orders where id=new.order_id and channel='site')))) then raise exception 'المنتج غير متاح على الموقع'; end if;
  select name, price into p from products where id = new.product_id;
  if p is null then
    return new;
  end if;
  if p.price is null or p.price <= 0 then
    raise exception 'المنتج «%» من غير سعر معتمد، مش ممكن يتباع.', p.name using errcode = 'P0001';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.site_place_order(p_items jsonb, p_name text, p_phone text, p_email text DEFAULT NULL::text, p_zone text DEFAULT NULL::text, p_address text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_cashback_used numeric DEFAULT 0, p_request uuid DEFAULT NULL::uuid, p_gift text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  insert into orders(id, customer_id, name, phone, email, governorate, address, note, status, request_id, placed_at,source_location)
  values (oid, cust, trim(p_name), ph, nullif(trim(coalesce(p_email,'')),''), zone, trim(p_address), nullif(trim(coalesce(p_note,'')),''), 'new', p_request, now(),(select warehouse from fulfillment_config where singleton))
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
  perform _notify('site_order','طلب موقع جديد #'||ono, trim(p_name)||' · '||tot||' ج.م', oid, (select warehouse from fulfillment_config where singleton), 'الموقع', 'manager', null);
  perform _wf_order_task(oid);
  return jsonb_build_object('order_id',oid,'order_no',ono,'subtotal',sub,'shipping',ship,'cashback_used',cb,'total',tot,'status','new','gift',gname);
end $function$;

CREATE OR REPLACE FUNCTION public.app_sale_void(p_sale uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s sales; x record; nt text := left(trim(coalesce(p_reason,'')),500); own uuid;
begin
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
end $function$;

CREATE OR REPLACE FUNCTION public._pay_calc(p_user uuid, p_month date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with r as (select p_month d1, (p_month + interval '1 month')::date d2, p_month::timestamp at time zone 'Africa/Cairo' a,
      (p_month + interval '1 month')::timestamp at time zone 'Africa/Cairo' b, _cairo_today() today),
  c as (select (e.x).*, (e.x).user_id is not null ok from (select _pay_eff(p_user, p_month) x) e),
  d0 as (select r.d1 + g dy, r.today, c.ok, c.shift_start, c.grace_min, c.late_amount, c.off_days, c.track_from, t.in_at, t.out_at, l.day is not null lv, l.note,
      coalesce(extract(dow from r.d1 + g)::int = any(c.off_days), false) off,
      case when t.in_at is not null and c.shift_start is not null
        then floor(extract(epoch from (t.in_at at time zone 'Africa/Cairo') - ((r.d1 + g) + c.shift_start))/60)::int end mins
    from r cross join c cross join lateral generate_series(0, r.d2 - r.d1 - 1) g
      left join attendance t on t.user_id = p_user and t.day = r.d1 + g left join staff_leave l on l.user_id = p_user and l.day = r.d1 + g),
  -- اللي جه يوم راحته أو إجازته أو قبل بداية الحساب ما يتحسبش عليه تأخير
  dd as (select d0.*, case
      when in_at is not null then case when mins > grace_min and not off and not lv and dy >= track_from then 'late' else 'present' end
      when lv then 'leave' when not ok or dy < track_from then 'untracked' when off then 'off'
      when dy = today then 'today' when dy > today then 'future' else 'absent' end st from d0),
  k as (select count(*) filter (where st = 'absent') ab, count(*) filter (where st = 'late') lt, count(*) filter (where st in ('present','late')) pr, count(*) filter (where st = 'leave') lv,
      coalesce(sum(mins) filter (where st = 'late'),0) lm,
      jsonb_agg(jsonb_build_object('day',dy,'state',st,'in_at',in_at,'out_at',out_at,'hours',round((extract(epoch from out_at - in_at)/3600)::numeric,2),
        'late_min',case when st = 'late' then mins else 0 end,'note',note) order by dy) days from dd),
  -- المرتجع على صاحب الفاتورة في شهر المرتجع (عشان النسبة)، مش على اللي عمل المرتجع
  -- فواتير طلبات الموقع (ومرتجعاتها) مش محسوبة: اللي بيسلّم مش هو اللي باع. بتبان لوحدها في web_net
  s as (select coalesce(sum(y.total) filter (where not web),0) v, coalesce(sum(y.total) filter (where web),0) wv from (select x.total-coalesce((select shipping from orders where sale_id=x.id),0) total, exists(select 1 from orders o where o.sale_id = x.id and o.channel='site') web
    from public.posted_sales x, r where x.user_id = p_user and x.created_at >= r.a and x.created_at < r.b) y),
  rt as (select coalesce(sum(y.total) filter (where not web),0) v, coalesce(sum(y.total) filter (where web),0) wv from (select x.total, exists(select 1 from orders o where o.sale_id = z.id and o.channel='site') web
    from r, returns x join public.posted_sales z on z.id = x.sale_id where z.user_id = p_user and x.status = 'posted' and x.created_at >= r.a and x.created_at < r.b) y),
  aj as (select coalesce(sum(x.amount) filter (where kind = 'bonus'),0) b, coalesce(sum(x.amount) filter (where kind = 'deduct'),0) d,
      coalesce(jsonb_agg(jsonb_build_object('day',x.day,'amount',x.amount,'note',x.note) order by x.day, x.created_at, x.id) filter (where kind = 'bonus'),'[]') bl,
      coalesce(jsonb_agg(jsonb_build_object('day',x.day,'amount',x.amount,'note',x.note) order by x.day, x.created_at, x.id) filter (where kind = 'deduct'),'[]') dl
    from staff_adjust x, r where x.user_id = p_user and x.day >= r.d1 and x.day < r.d2),
  -- السحب القديم من غير إجمالي بيتحسب من أصنافه، زي _day_close
  w0 as (select w.wdate, w.created_at, w.id, w.note, round(coalesce(w.total, (select sum(i.qty*coalesce(i.price,p.price,0)) from withdrawal_items i join products p on p.id = i.product_id where i.withdrawal_id = w.id), 0),2) v
    from withdrawals w, r where w.person_id = p_user and w.kind = 'salary' and w.wdate >= r.d1 and w.wdate < r.d2),
  wd as (select coalesce(sum(v),0) v, coalesce(jsonb_agg(jsonb_build_object('day',wdate,'total',v,'note',note) order by wdate, created_at, id),'[]') l from w0),
  m as (select case when c.pay_mode = 'daily' then coalesce(c.daily_rate,0) * (select count(*) from dd where st in ('present','late') and dy >= c.track_from and dy <= r.today) else coalesce(c.base,0) end base, coalesce(c.sale_pct,0) pct, coalesce(c.absence_amount,0) aa, coalesce(c.late_amount,0) la, s.v - rt.v sn,
      round((s.v - rt.v) * coalesce(c.sale_pct,0) / 100, 2) cm, k.ab * case when c.pay_mode = 'daily' then 0 else coalesce(c.absence_amount,0) end atot, k.lt * coalesce(c.late_amount,0) ltot from c, s, rt, k, r),
  av as (select coalesce(sum(amount),0) v, coalesce(jsonb_agg(jsonb_build_object('id',id,'day',day,'amount',amount,'note',note) order by day,created_at),'[]') l from staff_advances,r where user_id=p_user and day>=r.d1 and day<r.d2 and canceled_at is null),
  z as (select m.base + m.cm + aj.b gross, aj.d + m.atot + m.ltot + wd.v + av.v ded from m, aj, wd, av)
  select jsonb_build_object('user_id',p_user,'year',extract(year from r.d1)::int,'month',extract(month from r.d1)::int,'configured',c.ok,'ended',r.d2 <= r.today,
    'base',m.base,'pay_mode',c.pay_mode,'daily_rate',c.daily_rate,'paid_days',(select count(*) from dd where st in ('present','late') and dy >= c.track_from and dy <= r.today),'sales_total',s.v,'returns_total',rt.v,'sales_net',m.sn,'web_net',s.wv - rt.wv,'sale_pct',m.pct,'commission',m.cm,'bonus',aj.b,'deduct',aj.d,
    'absence_days',k.ab,'absence_amount',m.aa,'absence_total',m.atot,'late_days',k.lt,'late_minutes',k.lm,'late_amount',m.la,'late_total',m.ltot,
    'salary_withdrawals',wd.v,'advance_total',av.v,'advances',av.l,'gross',z.gross,'total_deduct',z.ded,'net',z.gross - z.ded,'bonuses',aj.bl,'deducts',aj.dl,'withdrawals',wd.l,
    'days',k.days,'present_days',k.pr,'leave_days',k.lv,'work_days',k.pr + k.ab,
    'shift_start',to_char(c.shift_start,'HH24:MI'),'grace_min',c.grace_min,'off_days',coalesce(to_jsonb(c.off_days),'[]'),'track_from',c.track_from)
  from r, c, k, s, rt, aj, wd, m, z, av
$function$;

CREATE OR REPLACE FUNCTION public.app_bill_get(p_kind text, p_id uuid)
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
    if not ((cu and s.customer_id is not null) or (can_loc(s.location_id) and greatest(my_perm('online_rep'),my_perm('ord'),my_perm('sell'),my_perm('move_ret'),my_perm('review'),my_perm('rep'),my_perm('log')) >= 1)) then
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
    if not ((greatest(my_perm('online_rep'),my_perm('ord')) >= 1 and can_loc(o.source_location)) or (cu and o.customer_id is not null)) then raise exception 'غير مسموح'; end if;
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
end $function$;

CREATE OR REPLACE FUNCTION public._voucher_post(p_kind text, p_frm text, p_tto text, p_items jsonb, p_note text, p_request uuid, p_supplier text, p_employee text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare rid uuid := gen_random_uuid(); it jsonb; q int; pid uuid; sup text; nt text; per text;
begin
  if p_kind='issue' then raise exception 'استخدم تكليفات الصرف واختر الموظف المنفذ؛ الخصم بعد تأكيده فقط';end if;
  sup := nullif(trim(coalesce(p_supplier,'')),'');
  nt := nullif(trim(coalesce(p_note,'')),'');
  per := nullif(trim(coalesce(p_employee,'')),'');
  if p_kind = 'issue' then sup := null; end if;
  if p_request is not null then
    perform pg_advisory_xact_lock(hashtext(p_request::text));
    select id into rid from voucher_requests where request_id = p_request;
    if found then return rid; end if;
    rid := gen_random_uuid();
  end if;
  insert into voucher_requests(id,kind,from_location,to_location,note,status,user_id,employee,request_id,supplier)
  values (rid,p_kind,p_frm,p_tto,nt,'posted',auth.uid(),per,p_request,sup);
  if p_kind = 'issue' then
    insert into transfers(id,from_location,to_location,user_id,note,request_id)
    values (rid,p_frm,p_tto,auth.uid(),nt,p_request);
  end if;
  for it in select * from jsonb_array_elements(p_items) loop
    pid := (it->>'product_id')::uuid;
    q := (it->>'qty')::int;
    if q is null or q <= 0 then raise exception 'كمية غير صحيحة'; end if;
    insert into voucher_request_items(request_id,product_id,qty) values (rid,pid,q)
      on conflict (request_id,product_id) do update set qty = voucher_request_items.qty + excluded.qty;
    if p_kind = 'issue' then
      insert into transfer_items(transfer_id,product_id,qty) values (rid,pid,q)
        on conflict (transfer_id,product_id) do update set qty = transfer_items.qty + excluded.qty;
      perform _move(p_frm,pid,-q,'issue_out',rid,coalesce(nt,'إذن صرف'),false,per);
      perform _move(p_tto,pid,q,'issue_in',rid,coalesce(nt,'إذن صرف'),false,per);
    else
      perform _move(p_tto,pid,q,'receive',rid,coalesce(nt,'إذن استلام'),false,per);
    end if;
  end loop;
  perform _notify('voucher_request', case p_kind when 'issue' then 'إذن صرف اتنفذ' else 'إذن استلام اتنفذ' end,
    coalesce(per,'') || ' نفذ ' || case p_kind when 'issue' then 'إذن صرف' else 'إذن استلام' end
    || coalesce(' من المورد '||sup,'') || ' واتحرك المخزون', rid, coalesce(p_frm,p_tto), per);
  return rid;
end $function$;

create or replace function public.pos_order_confirm(p_order uuid) returns void
language plpgsql security definer set search_path=public as $$declare o orders;begin
 perform need('ord',2);select * into o from orders where id=p_order for update;
 if not found then raise exception 'الطلب غير موجود';end if;perform need_loc(o.source_location);
 if o.status not in('new','confirmed') and not(o.status='out_for_delivery' and o.sale_id is null) then raise exception 'الطلب غير قابل للاعتماد';end if;
 update orders set status='confirmed',confirmed_at=coalesce(confirmed_at,now()),confirmed_by=coalesce(confirmed_by,auth.uid()) where id=o.id;
 perform _wf_order_task(o.id);
end$$;
create or replace function public.pos_order_out(p_order uuid) returns void
language plpgsql security definer set search_path=public as $$declare o orders;begin
 perform need('ord',2);select * into o from orders where id=p_order for update;
 if not found then raise exception 'الطلب غير موجود';end if;perform need_loc(o.source_location);
 if o.status='out_for_delivery' and o.sale_id is not null then return;end if;
 raise exception 'خروج الطلب يتم بتأكيد الصرف الفعلي من الموظف المكلف في مهام التجهيز';
end$$;
create or replace function public.pos_order_deliver(p_order uuid) returns uuid
language plpgsql security definer set search_path=public as $$
declare o orders;rate numeric;earn numeric;pts numeric;bal numeric;
begin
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
end$$;
create or replace function public.pos_order_cancel(p_order uuid,p_reason text default null) returns void
language plpgsql security definer set search_path=public as $$begin
 perform app_online_cancel(p_order,coalesce(p_reason,'إلغاء الطلب قبل الصرف'),false,gen_random_uuid());
end$$;

CREATE OR REPLACE FUNCTION public.site_stock_ok(p_pid uuid, p_qty integer)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare comp record; a int;
begin
  if exists(select 1 from bundles where product_id = p_pid) then
    for comp in select product_id, qty from bundle_items where bundle_id = p_pid loop
      select coalesce(qty,0) into a from stock where location_id=(select warehouse from fulfillment_config where singleton) and product_id=comp.product_id;
      if coalesce(a,0) < p_qty*comp.qty then return false; end if;
    end loop;
    return true;
  end if;
  select coalesce(qty,0) into a from stock where location_id=(select warehouse from fulfillment_config where singleton) and product_id=p_pid;
  return coalesce(a,0) >= p_qty;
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
create or replace view public.site_products as  SELECT id,
        CASE
            WHEN site_visible THEN code
            ELSE NULL::text
        END AS code,
    site_sku,
        CASE
            WHEN site_visible THEN name
            ELSE NULL::text
        END AS name,
        CASE
            WHEN site_visible THEN size_label
            ELSE NULL::text
        END AS size_label,
        CASE
            WHEN site_visible THEN category
            ELSE NULL::text
        END AS category,
        CASE
            WHEN site_visible THEN price
            ELSE NULL::numeric
        END::numeric(10,2) AS price,
        CASE
            WHEN site_visible THEN image
            ELSE NULL::text
        END AS image,
    active AND site_visible AS active,
        CASE
            WHEN NOT COALESCE(active, false) OR NOT site_visible THEN false
            WHEN (EXISTS ( SELECT 1
               FROM bundles b
              WHERE b.product_id = p.id)) THEN COALESCE(( SELECT bool_and(COALESCE(st.qty, 0) >= bi.qty) AS bool_and
               FROM bundle_items bi
                 LEFT JOIN stock st ON st.product_id = bi.product_id AND st.location_id = (select warehouse from fulfillment_config where singleton)
              WHERE bi.bundle_id = p.id), false)
            ELSE COALESCE(( SELECT s.qty
               FROM stock s
              WHERE s.product_id = p.id AND s.location_id = (select warehouse from fulfillment_config where singleton)), 0) > 0
        END AS in_stock
   FROM products p
  WHERE site_visible OR site_sku IS NOT NULL;
create function public.app_online_badge() returns jsonb
language plpgsql stable security definer set search_path=public as $$begin
 perform need('ord',1);
 return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'order_no',order_no,'name',name) order by placed_at desc),'[]') from orders where status='new' and can_loc(source_location));
end$$;
revoke all on function public.app_online_badge() from public,anon;
grant execute on function public.app_online_badge() to authenticated;
-- New private helpers are never RPC endpoints. Tables have no client policies or grants.
do $$declare r record;begin
 for r in select p.oid::regprocedure sig,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and (p.proname like '\_wf\_%' escape '\' or p.proname in
   ('app_fulfillment_people','app_fulfillment_config','app_transfer_plan','app_online_order_create','app_fulfillment_assign','app_order_assign',
    'app_fulfillment_dispatch','app_fulfillment_tracking','app_transfer_correct','app_transfer_close','app_fulfillment_list','app_fulfillment_get','app_online_list','app_online_report','app_online_cancel')) loop
  execute 'revoke all on function '||r.sig||' from public,anon,authenticated';
  if r.proname not like '\_wf\_%' escape '\' then execute 'grant execute on function '||r.sig||' to authenticated';end if;
 end loop;
end$$;
notify pgrst,'reload schema';
commit;
