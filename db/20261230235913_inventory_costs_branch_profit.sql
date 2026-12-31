-- Product costing, weighted inventory values, branch operating charges and offers.
begin;
set local lock_timeout='5s';
create table public.cost_materials(id uuid primary key default gen_random_uuid(),name text not null,supplier_id uuid references suppliers(id),unit text not null check(unit in('g','kg','ml','l','unit')),purchase_qty numeric not null check(purchase_qty>0),price numeric not null check(price>=0),active boolean not null default true,updated_at timestamptz not null default now());
create table public.cost_versions(id uuid primary key default gen_random_uuid(),product_id uuid not null references products(id),supplier_id uuid references suppliers(id),effective_at timestamptz not null default now(),status text not null check(status in('approved','estimated','incomplete')),mode text not null check(mode in('ready','recipe')),lines jsonb not null,total numeric(20,6),note text,created_by uuid,created_at timestamptz not null default now(),request_id uuid unique not null);
create index cost_versions_effective on cost_versions(product_id,effective_at desc,created_at desc);
create table public.cost_stock(location_id text not null references locations(id),product_id uuid not null references products(id),qty integer not null check(qty>=0),known_qty numeric(20,9) not null default 0,estimated_qty numeric(20,9) not null default 0,value numeric(24,9) not null default 0,primary key(location_id,product_id),check(known_qty>=0 and known_qty<=qty and estimated_qty>=0 and estimated_qty<=known_qty and value>=0));
insert into cost_stock(location_id,product_id,qty) select location_id,product_id,qty from stock;
create table public.cost_movements(movement_id bigint primary key references movements(id),location_id text not null,product_id uuid not null,qty integer not null,known_delta numeric(20,9) not null,value_delta numeric(24,9) not null,estimated_delta numeric(20,9) not null,unit_cost numeric(20,9),complete boolean not null,basis text not null,kind text not null,ref uuid,created_at timestamptz not null default now());
create index cost_movements_ref on cost_movements(ref,product_id,location_id,movement_id);
create table public.cost_receipts(id uuid primary key default gen_random_uuid(),request_id uuid unique not null,voucher_id uuid references voucher_requests(id),location_id text not null references locations(id),supplier_id uuid references suppliers(id),lines jsonb not null,note text,created_by uuid,created_at timestamptz not null default now());
create table public.cost_sale_overrides(id uuid primary key default gen_random_uuid(),sale_id uuid not null references sales(id),product_id uuid not null references products(id),unit_cost numeric(20,6) not null check(unit_cost>=0),reason text not null,created_by uuid,created_at timestamptz not null default now(),request_id uuid unique not null,gift boolean not null default false);
create index cost_override_latest on cost_sale_overrides(sale_id,product_id,created_at desc,id);
create table public.cost_audit(id uuid primary key default gen_random_uuid(),action text not null,ref uuid,location_id text,product_id uuid,before_data jsonb,after_data jsonb,reason text,actor uuid,created_at timestamptz not null default now(),request_id uuid unique);
create table public.branch_contracts(id uuid primary key default gen_random_uuid(),location_id text not null references locations(id),starts date not null,ends date,mode text not null check(mode in('fixed','commission','both')),rent numeric not null default 0 check(rent>=0),rent_period text not null check(rent_period in('month','day','period')),commission_pct numeric not null default 0 check(commission_pct between 0 and 100),commission_basis text not null check(commission_basis in('net_merch','gross_merch','net_total')),note text,created_by uuid,created_at timestamptz not null default now(),check(ends is null or ends>=starts),check(rent_period<>'period' or ends is not null));
create index branch_contract_dates on branch_contracts(location_id,starts,ends);
create table public.branch_charges(id uuid primary key default gen_random_uuid(),location_id text not null references locations(id),category text not null check(category in('rent','commission','event_commission','transport','wages','utilities','samples','breakage','shipping','other','sales_discount')),amount numeric(18,2) not null,period_from date not null,period_to date not null,mode text not null check(mode in('additional','settlement')),task_id uuid references fulfillment_tasks(id),trip_id uuid,expense_id uuid references expenses(id),campaign_id uuid,note text not null,status text not null default 'posted' check(status in('posted','canceled')),created_by uuid,created_at timestamptz not null default now(),canceled_by uuid,canceled_at timestamptz,request_id uuid not null unique,check(period_to>=period_from and period_to-period_from<=366),check(mode<>'settlement' or category in('rent','commission')));
create unique index branch_charges_expense on branch_charges(expense_id) where status='posted' and expense_id is not null;
create index branch_charges_period on branch_charges(location_id,period_from,period_to) where status='posted';
create table public.branch_campaigns(id uuid primary key default gen_random_uuid(),location_id text not null references locations(id),name text not null,starts_at timestamptz not null,ends_at timestamptz not null,discount_kind text not null check(discount_kind in('percent','amount','gift')),discount_value numeric not null default 0 check(discount_value>=0),min_qty integer not null default 1 check(min_qty>0),product_ids uuid[],gift_product_id uuid references products(id),gift_qty integer not null default 1 check(gift_qty>0),active boolean not null default true,note text,created_by uuid,created_at timestamptz not null default now(),check(ends_at>starts_at));
create table public.sale_campaigns(sale_id uuid primary key references sales(id),campaign_id uuid not null references branch_campaigns(id),discount numeric not null default 0,gift_qty integer not null default 0,snapshot jsonb not null,created_at timestamptz not null default now());
create table public.order_campaigns(order_id uuid primary key references orders(id),campaign_id uuid not null references branch_campaigns(id),snapshot jsonb not null);
do $$declare t text;begin foreach t in array array['cost_materials','cost_versions','cost_stock','cost_movements','cost_receipts','cost_sale_overrides','cost_audit','branch_contracts','branch_charges','branch_campaigns','sale_campaigns','order_campaigns'] loop execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from public,anon,authenticated',t);end loop;end$$;

create or replace function public._pages() returns text[] language sql immutable as $$select array['sell','ord','move_recv','move_issue','move_ret','stock','all','prod','review','sup','cust','revs','fb','dispatch_plan','online_rep','costs','branch_fin','exp','wd','rep','log','people','jobs','zones','set','notif','disc']$$;
create function public._cost_factor(u text) returns numeric language sql immutable as $$select case u when 'g' then 1 when 'kg' then 1000 when 'ml' then 1 when 'l' then 1000 when 'unit' then 1 end$$;
create function public._cost_family(u text) returns text language sql immutable as $$select case when u in('g','kg') then 'mass' when u in('ml','l') then 'volume' when u='unit' then 'count' end$$;
create function public._cost_total(p_lines jsonb) returns numeric language plpgsql immutable as $$declare x jsonb;q numeric;per numeric;price numeric;loss numeric;t numeric:=0;missing boolean:=false;u text;v text;begin
 if jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines) not between 1 and 100 then raise exception 'أضف من بند إلى 100 بند تكلفة';end if;
 for x in select * from jsonb_array_elements(p_lines) loop
  u:=coalesce(x->>'qty_unit','unit');v:=coalesce(x->>'purchase_unit',u);q:=coalesce((x->>'qty')::numeric,1);per:=coalesce((x->>'purchase_qty')::numeric,1);loss:=coalesce((x->>'loss_pct')::numeric,0);price:=nullif(x->>'price','')::numeric;
  if length(trim(coalesce(x->>'name','')))<1 or _cost_family(u) is null or _cost_family(v) is distinct from _cost_family(u) or q<=0 or q>1000000000 or per<=0 or per>1000000000 or loss<0 or loss>=100 or q::text in('NaN','Infinity') or per::text in('NaN','Infinity') then raise exception 'راجع اسم البند والكمية ووحدات القياس والفاقد';end if;
  if price is null then missing:=true;elsif price<0 or price>1000000000 or price::text in('NaN','Infinity') then raise exception 'سعر التكلفة غير صحيح';else t:=t+q*_cost_factor(u)/(per*_cost_factor(v))*price/(1-loss/100);end if;
 end loop;
 return case when missing then null else round(t,6) end;
end$$;
create function public._cost_version(p_product uuid,p_at timestamptz default now()) returns cost_versions language sql stable security definer set search_path=public as $$select * from cost_versions where product_id=p_product and effective_at<=p_at order by effective_at desc,created_at desc,id desc limit 1$$;
create function public.app_cost_save(p_product uuid,p jsonb,p_request uuid) returns uuid language plpgsql security definer set search_path=public as $$declare v cost_versions;t numeric;sup uuid:=nullif(p->>'supplier_id','')::uuid;at timestamptz:=coalesce((p->>'effective_at')::timestamptz,now());st text:=coalesce(p->>'status','approved');begin
 perform need('costs',2);if p_request is null then raise exception 'رقم العملية ناقص';end if;perform pg_advisory_xact_lock(hashtext(p_request::text));select * into v from cost_versions where request_id=p_request;if found then if v.created_by is distinct from auth.uid() then raise exception 'رقم العملية مستخدم';end if;return v.id;end if;
 if not exists(select 1 from products where id=p_product) or exists(select 1 from bundles where product_id=p_product) then raise exception 'الصنف غير موجود أو عرض تُحسب تكلفته من مكوناته';end if;
 t:=_cost_total(p->'lines');if t is null then st:='incomplete';end if;if st not in('approved','estimated','incomplete') or coalesce(p->>'mode','recipe') not in('ready','recipe') then raise exception 'حالة التكلفة غير صحيحة';end if;
 insert into cost_versions(product_id,supplier_id,effective_at,status,mode,lines,total,note,created_by,request_id) values(p_product,sup,at,st,coalesce(p->>'mode','recipe'),p->'lines',case when st='incomplete' then null else t end,left(p->>'note',1000),auth.uid(),p_request) returning * into v;
 insert into cost_audit(action,ref,product_id,after_data,actor,request_id) values('cost_version',v.id,p_product,to_jsonb(v),auth.uid(),p_request);return v.id;
end$$;
create function public.app_cost_material_save(p jsonb) returns uuid language plpgsql security definer set search_path=public as $$declare rid uuid:=coalesce(nullif(p->>'id','')::uuid,gen_random_uuid());b jsonb;a jsonb;begin
 perform need('costs',2);if length(trim(coalesce(p->>'name','')))<2 then raise exception 'اسم مكون التكلفة مطلوب';end if;
 perform _cost_total(jsonb_build_array(jsonb_build_object('name',p->>'name','qty',1,'purchase_qty',p->>'purchase_qty','price',p->>'price','qty_unit',p->>'unit','purchase_unit',p->>'unit')));
 select to_jsonb(m) into b from cost_materials m where m.id=rid for update;
 insert into cost_materials(id,name,supplier_id,unit,purchase_qty,price,active) values(rid,left(trim(p->>'name'),150),nullif(p->>'supplier_id','')::uuid,p->>'unit',(p->>'purchase_qty')::numeric,(p->>'price')::numeric,coalesce((p->>'active')::boolean,true))
 on conflict(id) do update set name=excluded.name,supplier_id=excluded.supplier_id,unit=excluded.unit,purchase_qty=excluded.purchase_qty,price=excluded.price,active=excluded.active,updated_at=now() returning to_jsonb(cost_materials.*) into a;
 insert into cost_audit(action,ref,before_data,after_data,actor) values('material',rid,b,a,auth.uid());return rid;
end$$;
create function public.app_cost_opening(p_location text,p_product uuid,p_unit_cost numeric,p_estimated boolean,p_reason text,p_request uuid) returns void language plpgsql security definer set search_path=public as $$declare q integer;b jsonb;begin
 perform need('costs',3);perform need_loc(p_location);if p_unit_cost is null or p_unit_cost<0 or p_unit_cost>1000000000 or length(trim(coalesce(p_reason,'')))<3 or p_request is null then raise exception 'راجع التكلفة واكتب سبب اعتماد الرصيد';end if;
 perform pg_advisory_xact_lock(hashtext(p_request::text));if exists(select 1 from cost_audit where request_id=p_request) then if exists(select 1 from cost_audit where request_id=p_request and actor=auth.uid() and action='opening' and product_id=p_product and location_id=p_location) then return;else raise exception 'رقم العملية مستخدم';end if;end if;
 select qty into q from stock where location_id=p_location and product_id=p_product for update;if not found or q<0 then raise exception 'الرصيد غير مسجل أو سالب';end if;
 select to_jsonb(c) into b from cost_stock c where location_id=p_location and product_id=p_product for update;
 insert into cost_stock values(p_location,p_product,q,q,case when p_estimated then q else 0 end,round(q*p_unit_cost,9)) on conflict(location_id,product_id) do update set qty=excluded.qty,known_qty=excluded.known_qty,estimated_qty=excluded.estimated_qty,value=excluded.value;
 insert into cost_audit(action,location_id,product_id,before_data,after_data,reason,actor,request_id) values('opening',p_location,p_product,b,jsonb_build_object('qty',q,'unit_cost',p_unit_cost,'estimated',p_estimated),left(p_reason,1000),auth.uid(),p_request);
end$$;

create function public._cost_ref(p_ref uuid,p_product uuid,p_location text,p_no_gifts boolean default false) returns jsonb language sql stable security definer set search_path=public as $$
 select case when coalesce(sum(qty),0)<>0 then jsonb_build_object('unit',sum(value_delta)/sum(qty),'known',sum(known_delta)/sum(qty),'estimated',sum(estimated_delta)/sum(qty)) end from cost_movements where ref=p_ref and product_id=p_product and location_id=p_location and (not p_no_gifts or kind<>'gift')
$$;
create function public._cost_on_move() returns trigger language plpgsql security definer set search_path=public as $$
declare c cost_stock;v cost_versions;b jsonb;src cost_movements;kd numeric:=0;ed numeric:=0;vd numeric:=0;q integer:=abs(new.qty);before_q integer;raw jsonb;uc numeric;bas text:='unknown';transfer boolean:=false;origin uuid;
begin
 if new.qty=0 then return new;end if;
 select qty-new.qty into before_q from stock where location_id=new.location_id and product_id=new.product_id;
 insert into cost_stock(location_id,product_id,qty) values(new.location_id,new.product_id,before_q) on conflict do nothing;
 select * into c from cost_stock where location_id=new.location_id and product_id=new.product_id for update;
 if c.qty<>before_q or c.qty+new.qty<0 then raise exception 'رصيد التكلفة لا يطابق المخزون؛ راجع اعتماد الرصيد قبل المتابعة';end if;
 transfer:=new.kind in('issue_out','issue_in') or exists(select 1 from fulfillment_tasks where id=new.ref and kind='transfer') or exists(select 1 from voucher_requests where id=new.ref and kind='issue');
 if new.qty<0 then
  if c.qty>0 then kd:=round(q*c.known_qty/c.qty,9);ed:=round(q*c.estimated_qty/c.qty,9);vd:=round(q*c.value/c.qty,9);end if;
  bas:='weighted_average';
 else
  if transfer then
   select * into src from cost_movements where ref=new.ref and product_id=new.product_id and location_id<>new.location_id and qty<0 order by movement_id desc limit 1;
   if found then b:=jsonb_build_object('unit',src.value_delta/src.qty,'known',src.known_delta/src.qty,'estimated',src.estimated_delta/src.qty);bas:='transfer';end if;
  elsif new.kind='return' then
   select sale_id into origin from returns where id=new.ref;b:=_cost_ref(origin,new.product_id,new.location_id,true);bas:='original_sale';
  elsif new.kind='adjust' and (exists(select 1 from sales where id=new.ref) or exists(select 1 from fulfillment_tasks where stock_ref=new.ref)) then b:=_cost_ref(new.ref,new.product_id,new.location_id);bas:='sale_reversal';
  elsif new.kind='adjust' and exists(select 1 from returns where id=new.ref) then b:=_cost_ref(new.ref,new.product_id,new.location_id);bas:='return_adjustment';
  end if;
  if b is not null then vd:=round(q*(b->>'unit')::numeric,9);kd:=round(q*(b->>'known')::numeric,9);ed:=round(q*(b->>'estimated')::numeric,9);
  else
   raw:=nullif(current_setting('app.cost_receipt',true),'')::jsonb;
   if new.kind='receive' and raw ? new.product_id::text then uc:=(raw->new.product_id::text->>'unit_cost')::numeric;bas:='purchase';
   else v:=_cost_version(new.product_id,new.created_at);uc:=case when v.status in('approved','estimated') then v.total end;bas:='approved_standard';end if;
   if uc is not null then vd:=round(q*uc,9);kd:=q;ed:=case when bas='purchase' then 0 else q end;end if;
  end if;
 end if;
 if kd<0 or kd>q+0.00000001 or ed<0 or ed>kd+0.00000001 or vd<0 then raise exception 'أساس تكلفة غير صالح؛ راجع العملية الأصلية';end if;
 kd:=least(q,kd);ed:=least(kd,ed);
 if new.qty<0 then kd:=-kd;ed:=-ed;vd:=-vd;end if;
 update cost_stock set qty=qty+new.qty,known_qty=case when qty+new.qty=0 then 0 else greatest(0,least(qty+new.qty,known_qty+kd)) end,estimated_qty=case when qty+new.qty=0 then 0 else greatest(0,least(known_qty+kd,estimated_qty+ed)) end,value=case when qty+new.qty=0 then 0 else greatest(0,value+vd) end where location_id=new.location_id and product_id=new.product_id;
 insert into cost_movements(movement_id,location_id,product_id,qty,known_delta,value_delta,estimated_delta,unit_cost,complete,basis,kind,ref,created_at) values(new.id,new.location_id,new.product_id,new.qty,kd,vd,ed,case when abs(kd-q*sign(new.qty))<0.00000001 then abs(vd)/q end,abs(abs(kd)-q)<0.00000001,bas,new.kind,new.ref,new.created_at);
 return new;
end$$;
create trigger cost_movement_ledger after insert on public.movements for each row execute function public._cost_on_move();

create function public.app_cost_receive(p_location text,p_supplier uuid,p_lines jsonb,p_note text,p_request uuid) returns uuid language plpgsql security definer set search_path=public as $$declare rid uuid;vid uuid;x jsonb;ctx jsonb:='{}';items jsonb:='[]';u numeric;begin
 perform need('costs',2);perform need('move_recv',2);perform need_loc(p_location);if p_request is null or jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines) not between 1 and 200 then raise exception 'راجع أصناف التوريد';end if;
 perform pg_advisory_xact_lock(hashtext(p_request::text));select r.id into rid from cost_receipts r where request_id=p_request;if found then if not exists(select 1 from cost_receipts where request_id=p_request and created_by=auth.uid() and location_id=p_location) then raise exception 'رقم العملية مستخدم';end if;return rid;end if;
 for x in select * from jsonb_array_elements(p_lines) loop
  u:=(x->>'unit_cost')::numeric;if u is null or u<0 or u>1000000000 or (x->>'qty')::integer<=0 or exists(select 1 from bundles where product_id=(x->>'product_id')::uuid) or ctx ? (x->>'product_id') then raise exception 'تكلفة التوريد أو الكمية غير صحيحة أو الصنف مكرر';end if;
  ctx:=ctx||jsonb_build_object(x->>'product_id',jsonb_build_object('unit_cost',u));items:=items||jsonb_build_array(jsonb_build_object('product_id',x->>'product_id','qty',x->>'qty'));
 end loop;
 insert into cost_receipts(request_id,location_id,supplier_id,lines,note,created_by) values(p_request,p_location,p_supplier,p_lines,left(p_note,1000),auth.uid()) returning cost_receipts.id into rid;
 perform set_config('app.cost_receipt',ctx::text,true);
 vid:=app_voucher_post_at('receive',p_location,null,items,p_note,p_request,(select name from suppliers where suppliers.id=p_supplier));
 perform set_config('app.cost_receipt','',true);update cost_receipts set voucher_id=vid where cost_receipts.id=rid;return rid;
end$$;
create function public.app_cost_sale_override(p_sale uuid,p_product uuid,p_cost numeric,p_reason text,p_request uuid,p_gift boolean default false) returns void language plpgsql security definer set search_path=public as $$begin
 perform need('costs',3);perform need_loc((select location_id from sales where id=p_sale));if p_request is null or p_cost is null or p_cost<0 or p_cost>1000000000 or length(trim(coalesce(p_reason,'')))<3 or (not p_gift and not exists(select 1 from sale_items where sale_id=p_sale and product_id=p_product)) or (p_gift and not exists(select 1 from _profit_gifts(p_sale) where product_id=p_product)) then raise exception 'راجع التكلفة والصنف واكتب السبب';end if;
 perform pg_advisory_xact_lock(hashtext(p_request::text));if exists(select 1 from cost_sale_overrides where request_id=p_request) then if exists(select 1 from cost_sale_overrides where request_id=p_request and created_by=auth.uid() and sale_id=p_sale and product_id=p_product and gift=p_gift) then return;else raise exception 'رقم العملية مستخدم';end if;end if;
 if (not p_gift and exists(select 1 from _profit_sale_lines(p_sale) where product_id=p_product and complete)) or (p_gift and exists(select 1 from _profit_gifts(p_sale) where product_id=p_product and complete)) then raise exception 'التكلفة محفوظة بالفعل؛ لا يُسمح باستبدال أساس تكلفة معلوم';end if;
 insert into cost_sale_overrides(sale_id,product_id,unit_cost,reason,created_by,request_id,gift) values(p_sale,p_product,p_cost,left(p_reason,1000),auth.uid(),p_request,p_gift);
 insert into cost_audit(action,ref,location_id,product_id,after_data,reason,actor,request_id) values('historical_sale_cost',p_sale,(select location_id from sales where id=p_sale),p_product,jsonb_build_object('unit_cost',p_cost,'gift',p_gift),p_reason,auth.uid(),p_request);
end$$;

create function public.app_cost_catalog() returns jsonb language plpgsql stable security definer set search_path=public as $$begin
 perform need('costs',1);
 return jsonb_build_object('products',(select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object('cost',to_jsonb(v),'bundle',exists(select 1 from bundles where product_id=p.id),'bundle_parts',(select jsonb_agg(to_jsonb(b)) from bundle_items b where bundle_id=p.id)) order by p.code),'[]') from products p left join lateral _cost_version(p.id) v on true),
 'suppliers',(select coalesce(jsonb_agg(to_jsonb(s) order by name),'[]') from suppliers s),'supplier_items',(select coalesce(jsonb_agg(to_jsonb(i)),'[]') from supplier_items i),
 'materials',(select coalesce(jsonb_agg(to_jsonb(m) order by name),'[]') from cost_materials m),
 'balances',(select coalesce(jsonb_agg(to_jsonb(c)||jsonb_build_object('location_name',l.name,'unit_cost',case when c.known_qty>0 then c.value/c.known_qty end)),'[]') from cost_stock c join locations l on l.id=c.location_id where can_loc(c.location_id)));
end$$;
create function public.app_cost_history(p_product uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$begin perform need('costs',1);return jsonb_build_object('versions',(select coalesce(jsonb_agg(to_jsonb(v)||jsonb_build_object('actor',_wf_person(v.created_by)) order by created_at desc),'[]') from cost_versions v where product_id=p_product),'allocations',(select coalesce(jsonb_agg(to_jsonb(a)),'[]') from branch_allocations a where not exists(select 1 from branch_charges c where c.trip_id=a.id and not can_loc(c.location_id)) and exists(select 1 from branch_charges c where c.trip_id=a.id and (p_location is null or c.location_id=p_location) and c.period_from<=p_to and c.period_to>=p_from)),
 'audit',(select coalesce(jsonb_agg(to_jsonb(a)||jsonb_build_object('actor_name',_wf_person(a.actor)) order by created_at desc),'[]') from cost_audit a where product_id=p_product and (location_id is null or can_loc(location_id))));end$$;
create function public.app_cost_bulk(p_rows jsonb,p_request uuid) returns integer language plpgsql security definer set search_path=public as $$declare x jsonb;n integer:=0;pid uuid;rid uuid;begin
 perform need('costs',2);if p_request is null or jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows) not between 1 and 1000 then raise exception 'راجع ملف التكاليف (حتى 1000 منتج)';end if;
 perform pg_advisory_xact_lock(hashtext(p_request::text));if exists(select 1 from cost_audit where request_id=p_request) then if exists(select 1 from cost_audit where request_id=p_request and actor=auth.uid() and action='bulk') then return (select (after_data->>'count')::int from cost_audit where request_id=p_request);else raise exception 'رقم العملية مستخدم';end if;end if;
 if (select count(*)<>count(distinct upper(trim(x->>'code'))) from jsonb_array_elements(p_rows) x) then raise exception 'كود منتج مكرر في الملف';end if;
 for x in select * from jsonb_array_elements(p_rows) loop
  select id into pid from products where upper(code)=upper(trim(x->>'code'));if not found then raise exception 'كود منتج غير موجود: %',x->>'code';end if;
  rid:=app_cost_save(pid,x,gen_random_uuid());n:=n+1;
 end loop;
 insert into cost_audit(action,after_data,actor,request_id) values('bulk',jsonb_build_object('count',n),auth.uid(),p_request);return n;
end$$;

create function public.app_branch_contract(p jsonb,p_reason text) returns uuid language plpgsql security definer set search_path=public as $$declare rid uuid:=coalesce(nullif(p->>'id','')::uuid,gen_random_uuid());loc text:=p->>'location_id';a date:=(p->>'starts')::date;b date:=nullif(p->>'ends','')::date;old jsonb;begin
 perform need('branch_fin',2);perform need_loc(loc);if a is null or length(trim(coalesce(p_reason,'')))<3 then raise exception 'حدد بداية الاتفاق واكتب سبب التسجيل';end if;
 perform pg_advisory_xact_lock(hashtext('branch-contract:'||loc));select to_jsonb(c) into old from branch_contracts c where c.id=rid for update;
 if old is not null and old->>'location_id'<>loc then raise exception 'لا يمكن نقل اتفاق بين فرعين';end if;
 -- A new effective version closes only an older open version; both are retained with audit.
 if old is null then
  insert into cost_audit(action,ref,location_id,before_data,after_data,reason,actor)
   select 'contract_closed',id,loc,to_jsonb(c),to_jsonb(c)||jsonb_build_object('ends',a-1),p_reason,auth.uid() from branch_contracts c where location_id=loc and ends is null and starts<a;
  update branch_contracts set ends=a-1 where location_id=loc and ends is null and starts<a;
 end if;
 if exists(select 1 from branch_contracts where location_id=loc and id<>rid and starts<=coalesce(b,'infinity'::date) and coalesce(ends,'infinity'::date)>=a) then raise exception 'الفترة تتداخل مع اتفاق آخر؛ راجع التواريخ';end if;
 insert into branch_contracts(id,location_id,starts,ends,mode,rent,rent_period,commission_pct,commission_basis,note,created_by)
 values(rid,loc,a,b,p->>'mode',coalesce((p->>'rent')::numeric,0),coalesce(p->>'rent_period','month'),coalesce((p->>'commission_pct')::numeric,0),coalesce(p->>'commission_basis','net_merch'),left(p->>'note',1000),auth.uid())
 on conflict(id) do update set starts=excluded.starts,ends=excluded.ends,mode=excluded.mode,rent=excluded.rent,rent_period=excluded.rent_period,commission_pct=excluded.commission_pct,commission_basis=excluded.commission_basis,note=excluded.note;
 insert into cost_audit(action,ref,location_id,before_data,after_data,reason,actor) values('contract',rid,loc,old,p,left(p_reason,1000),auth.uid());return rid;
end$$;
create function public.app_branch_charge(p jsonb,p_request uuid) returns uuid language plpgsql security definer set search_path=public as $$declare rid uuid;loc text:=p->>'location_id';amount numeric:=(p->>'amount')::numeric;a date:=(p->>'period_from')::date;b date:=(p->>'period_to')::date;cat text:=p->>'category';md text:=coalesce(p->>'mode','additional');tid uuid:=nullif(p->>'task_id','')::uuid;eid uuid:=nullif(p->>'expense_id','')::uuid;begin
 perform need('branch_fin',2);perform need_loc(loc);if p_request is null then raise exception 'رقم العملية ناقص';end if;perform pg_advisory_xact_lock(hashtext(p_request::text));select id into rid from branch_charges where request_id=p_request;if found then if not exists(select 1 from branch_charges where id=rid and created_by=auth.uid() and location_id=loc) then raise exception 'رقم العملية مستخدم';end if;return rid;end if;
 if amount is null or abs(amount)>1000000000 or amount<>round(amount,2) or a is null or b is null or length(trim(coalesce(p->>'note','')))<3 then raise exception 'راجع المبلغ والفترة واكتب البيان';end if;
 if md='settlement' then
  perform pg_advisory_xact_lock(hashtext('branch-settlement:'||loc||cat));
  if exists(select 1 from branch_charges where location_id=loc and category=cat and mode='settlement' and status='posted' and period_from<=b and period_to>=a) then raise exception 'توجد تسوية لنفس البند والفترة؛ ألغ القديمة أولًا';end if;
 end if;
 if tid is not null and not exists(select 1 from fulfillment_tasks where id=tid and kind='transfer' and to_location=loc) then raise exception 'تكليف الصرف ليس لهذا الفرع';end if;
 if eid is not null then perform 1 from expenses where id=eid for update;end if;
 if eid is not null and exists(select 1 from branch_allocations where expense_id=eid and status='posted') then raise exception 'المصروف موزع بالفعل';end if;
 if eid is not null and not exists(select 1 from expenses e where e.id=eid and e.location_id=loc and e.amount=(p->>'amount')::numeric) then raise exception 'المصروف الأصلي لا يطابق الفرع أو المبلغ';end if;
 insert into branch_charges(location_id,category,amount,period_from,period_to,mode,task_id,trip_id,expense_id,campaign_id,note,created_by,request_id)
 values(loc,cat,amount,a,b,md,tid,nullif(p->>'trip_id','')::uuid,eid,nullif(p->>'campaign_id','')::uuid,left(p->>'note',1000),auth.uid(),p_request) returning id into rid;
 insert into cost_audit(action,ref,location_id,after_data,actor,request_id) values('branch_charge',rid,loc,p,auth.uid(),p_request);return rid;
end$$;
create function public.app_branch_charge_cancel(p_id uuid,p_reason text) returns void language plpgsql security definer set search_path=public as $$declare c branch_charges;begin perform need('branch_fin',3);select * into c from branch_charges where id=p_id for update;if not found then raise exception 'القيد غير موجود';end if;perform need_loc(c.location_id);if c.status='canceled' then return;end if;if exists(select 1 from branch_allocations where id=c.trip_id and status='posted') then raise exception 'ألغ التوزيع المجمع بالكامل بدل إلغاء نصيب فرع واحد';end if;if length(trim(coalesce(p_reason,'')))<3 then raise exception 'اكتب سبب الإلغاء';end if;update branch_charges set status='canceled',canceled_at=now(),canceled_by=auth.uid() where id=p_id;insert into cost_audit(action,ref,location_id,before_data,reason,actor) values('charge_canceled',p_id,c.location_id,to_jsonb(c),p_reason,auth.uid());end$$;
create function public.app_branch_trip(p_date date,p_total numeric,p_parts jsonb,p_note text,p_request uuid) returns uuid language plpgsql security definer set search_path=public as $$declare x jsonb;id uuid:=gen_random_uuid();n numeric;loc text;begin
 perform need('branch_fin',2);if p_request is null or p_total is null or p_total<0 or p_total<>round(p_total,2) or p_date is null or length(trim(coalesce(p_note,'')))<3 or jsonb_typeof(p_parts)<>'array' or jsonb_array_length(p_parts)<1 then raise exception 'راجع بيانات الرحلة';end if;
 perform pg_advisory_xact_lock(hashtext(p_request::text));if exists(select 1 from cost_audit where request_id=p_request) then if exists(select 1 from cost_audit where request_id=p_request and action='trip' and actor=auth.uid()) then return (select ref from cost_audit where request_id=p_request);else raise exception 'رقم العملية مستخدم';end if;end if;
 select sum((v->>'amount')::numeric) into n from jsonb_array_elements(p_parts) v;if n is distinct from p_total or exists(select 1 from jsonb_array_elements(p_parts) v where (v->>'amount')::numeric<0) then raise exception 'مجموع توزيع الفروع لا يساوي تكلفة الرحلة';end if;
 for x in select * from jsonb_array_elements(p_parts) loop loc:=x->>'location_id';perform need_loc(loc);perform app_branch_charge(jsonb_build_object('location_id',loc,'category','transport','amount',x->>'amount','period_from',p_date,'period_to',p_date,'mode','additional','trip_id',id,'task_id',x->>'task_id','note',p_note),gen_random_uuid());end loop;
 insert into cost_audit(action,ref,after_data,actor,request_id) values('trip',id,jsonb_build_object('total',p_total,'parts',p_parts),auth.uid(),p_request);return id;
end$$;


create table public.branch_allocations(id uuid primary key default gen_random_uuid(),expense_id uuid references expenses(id),total numeric not null,parts jsonb not null,created_by uuid,created_at timestamptz not null default now(),request_id uuid unique not null,status text not null default 'posted' check(status in('posted','canceled')));
create unique index branch_allocation_source on branch_allocations(expense_id) where status='posted' and expense_id is not null;
alter table public.branch_allocations enable row level security;
revoke all on public.branch_allocations from public,anon,authenticated;
create function public.app_branch_allocation(p_from date,p_to date,p_category text,p_total numeric,p_parts jsonb,p_expense uuid,p_note text,p_request uuid) returns uuid language plpgsql security definer set search_path=public as $$declare a branch_allocations;x jsonb;e expenses;rid uuid;begin
 perform need('branch_fin',2);if p_request is null then raise exception 'رقم العملية ناقص';end if;perform pg_advisory_xact_lock(hashtext(p_request::text));select * into a from branch_allocations where request_id=p_request;if found then if a.created_by is distinct from auth.uid() then raise exception 'رقم العملية مستخدم';end if;return a.id;end if;
 if p_total is null or p_total<=0 or p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 or p_category not in('transport','wages','utilities','samples','breakage','shipping','other') or jsonb_typeof(p_parts)<>'array' or jsonb_array_length(p_parts) not between 1 and 200 then raise exception 'راجع بيانات التوزيع';end if;
 if (select sum((v->>'amount')::numeric) from jsonb_array_elements(p_parts) v) is distinct from p_total or exists(select 1 from jsonb_array_elements(p_parts) v where (v->>'amount')::numeric is null or (v->>'amount')::numeric<=0) then raise exception 'مجموع الأنصبة يجب أن يساوي المصروف';end if;
 if p_expense is not null then select * into e from expenses where id=p_expense for update;if not found or e.amount<>p_total then raise exception 'المصروف الأصلي لا يطابق الإجمالي';end if;perform need_loc(e.location_id);if exists(select 1 from branch_charges where expense_id=p_expense and status='posted') then raise exception 'المصروف مرتبط بقيد آخر';end if;end if;
 insert into branch_allocations(expense_id,total,parts,created_by,request_id) values(p_expense,p_total,p_parts,auth.uid(),p_request) returning id into rid;
 for x in select * from jsonb_array_elements(p_parts) loop perform app_branch_charge(jsonb_build_object('location_id',x->>'location_id','category',p_category,'amount',x->>'amount','period_from',p_from,'period_to',p_to,'trip_id',rid,'note',p_note),gen_random_uuid());end loop;
 insert into cost_audit(action,ref,after_data,actor,request_id) values('allocation',rid,jsonb_build_object('expense_id',p_expense,'total',p_total,'parts',p_parts),auth.uid(),p_request);return rid;
end$$;
create function public.app_branch_allocation_cancel(p_id uuid,p_reason text) returns void language plpgsql security definer set search_path=public as $$declare a branch_allocations;c branch_charges;begin
 perform need('branch_fin',3);select * into a from branch_allocations where id=p_id for update;if not found then raise exception 'التوزيع غير موجود';end if;if a.status='canceled' then return;end if;if length(trim(coalesce(p_reason,'')))<3 then raise exception 'اكتب سبب الإلغاء';end if;
 if a.expense_id is not null then perform need_loc((select location_id from expenses where id=a.expense_id));end if;
 for c in select * from branch_charges where trip_id=p_id loop perform need_loc(c.location_id);end loop;
 update branch_charges set status='canceled',canceled_at=now(),canceled_by=auth.uid() where trip_id=p_id;
 update branch_allocations set status='canceled' where id=p_id;
 insert into cost_audit(action,ref,before_data,reason,actor) values('allocation_canceled',p_id,to_jsonb(a),p_reason,auth.uid());
end$$;
create function public._branch_sales_day(p_location text,p_day date) returns jsonb language sql stable security definer set search_path=public as $$
 with s as(select s.id,s.total,coalesce(o.shipping,0) shipping,coalesce((select sum(qty*price) from sale_items where sale_id=s.id),s.subtotal,s.total) gross from posted_sales s left join orders o on o.sale_id=s.id where s.location_id=p_location and s.created_at>=p_day::timestamp at time zone 'Africa/Cairo' and s.created_at<(p_day+1)::timestamp at time zone 'Africa/Cairo'),
 r as(select r.total,case when s.total>0 then round(r.total*greatest(s.total-coalesce(o.shipping,0),0)/s.total,2) else 0 end merch from returns r join posted_sales s on s.id=r.sale_id left join orders o on o.sale_id=s.id where r.status='posted' and r.location_id=p_location and r.created_at>=p_day::timestamp at time zone 'Africa/Cairo' and r.created_at<(p_day+1)::timestamp at time zone 'Africa/Cairo')
 select jsonb_build_object('net_total',(select coalesce(sum(total),0) from s)-(select coalesce(sum(total),0) from r),'net_merch',(select coalesce(sum(total-shipping),0) from s)-(select coalesce(sum(merch),0) from r),'gross_merch',(select coalesce(sum(gross),0) from s))
$$;
create function public._branch_cost_rows(p_from date,p_to date,p_location text default null) returns table(id uuid,expense_date date,location_id text,category text,amount numeric,details text,recorded_by text,basis text) language sql stable security definer set search_path=public as $$
 with days as(select dy::date d from generate_series(p_from::timestamp,p_to::timestamp,interval '1 day') dy),
 ch as(select c.*,d.d,c.amount/(c.period_to-c.period_from+1) daily_amount from branch_charges c join days d on d.d between c.period_from and c.period_to where c.status='posted' and can_loc(c.location_id) and (p_location is null or c.location_id=p_location)),
 ct as(select c.*,d.d,_branch_sales_day(c.location_id,d.d) sales from branch_contracts c join days d on d.d>=c.starts and d.d<=coalesce(c.ends,'infinity'::date) where can_loc(c.location_id) and (p_location is null or c.location_id=p_location)),
 planned as(select c.id,c.d,c.location_id,'rent'::text category,case c.rent_period when 'day' then c.rent when 'period' then c.rent/(c.ends-c.starts+1) else c.rent/extract(day from date_trunc('month',c.d::timestamp)+interval '1 month - 1 day') end amount,'إيجار تعاقدي'::text details,'contract'::text basis from ct c where c.mode in('fixed','both')
 union all select c.id,c.d,c.location_id,'commission',((c.sales->>c.commission_basis)::numeric-case when c.commission_basis='gross_merch' then 0 else (select coalesce(sum(daily_amount),0) from ch where location_id=c.location_id and d=c.d and category='sales_discount') end)*c.commission_pct/100,'عمولة تعاقدية','contract' from ct c where c.mode in('commission','both'))
 select e.id,e.expense_date,e.location_id,'other',e.amount,coalesce(e.details,'مصروف'),e.recorded_by,'recorded_expense' from expenses e where expense_date between p_from and p_to and can_loc(e.location_id) and (p_location is null or e.location_id=p_location) and not exists(select 1 from branch_charges c where c.expense_id=e.id and c.status='posted') and not exists(select 1 from branch_allocations a where a.expense_id=e.id and a.status='posted')
 union all select c.id,c.d,c.location_id,c.category,c.daily_amount,c.note,_wf_person(c.created_by),case when c.mode='settlement' then 'settlement' else 'additional' end from ch c where c.category<>'sales_discount'
 union all select p.id,p.d,p.location_id,p.category,p.amount,p.details,'اتفاق الفرع',p.basis from planned p where not exists(select 1 from ch where location_id=p.location_id and d=p.d and category=p.category and mode='settlement')
$$;
create function public._branch_discount(p_from date,p_to date,p_location text default null) returns numeric language sql stable security definer set search_path=public as $$select coalesce(sum(c.amount*greatest(0,least(p_to,c.period_to)-greatest(p_from,c.period_from)+1)/(c.period_to-c.period_from+1)),0) from branch_charges c where c.status='posted' and c.category='sales_discount' and c.period_from<=p_to and c.period_to>=p_from and can_loc(c.location_id) and (p_location is null or c.location_id=p_location)$$;

create function public._profit_sale_lines(p_sale uuid) returns table(product_id uuid,qty integer,revenue numeric,cost numeric,complete boolean,estimated boolean,basis text) language sql stable security definer set search_path=public as $$
 with i as(select * from _finance_lines(p_sale)),
 d as(select i.product_id logical_id,sp.product_id physical_id,i.qty*sp.qty demand from i cross join lateral _sale_parts(p_sale,i.product_id) sp),
 demand as(select physical_id,sum(demand) q from d group by physical_id),
 actual as(select m.product_id,-sum(m.qty) q,-sum(m.value_delta) value,coalesce(bool_and(m.complete),false) ok,coalesce(bool_or(m.estimated_delta<>0),false) est from cost_movements m where m.ref=p_sale and m.kind in('sale','adjust') and m.location_id=(select location_id from sales where id=p_sale) group by m.product_id),
 calc as(select d.logical_id,sum(coalesce(a.value,0)*d.demand/nullif(t.q,0)) value,bool_and(coalesce(a.ok,false) and a.q=t.q) ok,bool_or(coalesce(a.est,false)) est from d join demand t on t.physical_id=d.physical_id left join actual a on a.product_id=d.physical_id group by d.logical_id)
 select i.product_id,i.qty,i.net,coalesce(o.unit_cost*i.qty,c.value,0),o.id is not null or coalesce(c.ok,false),o.id is not null or coalesce(c.est,false),case when o.id is not null then 'historical_approved' else 'stock_weighted' end
 from i left join calc c on c.logical_id=i.product_id left join lateral(select * from cost_sale_overrides where sale_id=p_sale and product_id=i.product_id and not gift order by created_at desc,id desc limit 1) o on true
$$;
create function public._profit_gifts(p_sale uuid) returns table(product_id uuid,qty integer,cost numeric,complete boolean,estimated boolean) language sql stable security definer set search_path=public as $$
 with g as(select product_id,qty from sale_gifts where sale_id=p_sale union all select gift_product_id,1 from orders where sale_id=p_sale and gift_product_id is not null and not exists(select 1 from sale_gifts where sale_id=p_sale)),
 actual as(select product_id,-sum(qty) q,-sum(value_delta) v,bool_and(complete) ok,bool_or(estimated_delta<>0) est from cost_movements where ref=p_sale and kind='gift' group by product_id)
 select g.product_id,g.qty,coalesce(o.unit_cost*g.qty,a.v,0),o.id is not null or coalesce(a.ok and a.q=g.qty,false),o.id is not null or coalesce(a.est,false) from g left join actual a using(product_id) left join lateral(select * from cost_sale_overrides where sale_id=p_sale and product_id=g.product_id and gift order by created_at desc,id desc limit 1) o on true
$$;
create function public._profit_period(p_from date,p_to date,p_location text default null) returns jsonb language sql stable security definer set search_path=public as $$
 with bounds as(select p_from::timestamp at time zone 'Africa/Cairo' a,(p_to+1)::timestamp at time zone 'Africa/Cairo' b),
 s as(select x.* from posted_sales x,bounds where x.created_at>=a and x.created_at<b and can_loc(x.location_id) and (p_location is null or x.location_id=p_location)),
 r as(select r.* from returns r join posted_sales s on s.id=r.sale_id,bounds where r.status='posted' and r.created_at>=a and r.created_at<b and can_loc(r.location_id) and (p_location is null or r.location_id=p_location)),
 items as(select s.id sale_id,s.location_id,s.created_at,s.employee,l.*,p.name,p.code,p.size_label from s cross join lateral _profit_sale_lines(s.id) l join products p on p.id=l.product_id),
 back as(select r.id return_id,r.sale_id,r.location_id,l.product_id,i.qty,l.cost*i.qty/nullif(l.qty,0) cost,l.complete,l.estimated from r join return_items i on i.return_id=r.id cross join lateral _profit_sale_lines(r.sale_id) l where l.product_id=i.product_id),
 gifts as(select s.id sale_id,s.location_id,g.*,p.name from s cross join lateral _profit_gifts(s.id) g join products p on p.id=g.product_id),
 loss as(select m.* from cost_movements m,bounds where m.created_at>=a and m.created_at<b and m.kind='adjust' and m.qty<0 and can_loc(m.location_id) and (p_location is null or m.location_id=p_location)
 and not exists(select 1 from sales where id=m.ref) and not exists(select 1 from returns where id=m.ref) and not exists(select 1 from fulfillment_tasks where id=m.ref or stock_ref=m.ref) and not exists(select 1 from voucher_requests where id=m.ref)),
 missing as(select count(*) n from s where not exists(select 1 from sale_items where sale_id=s.id)),
 totals as(select (select coalesce(sum(cost),0) from items)-(select coalesce(sum(cost),0) from back) cogs,(select coalesce(sum(cost),0) from gifts) gift_cost,(select coalesce(-sum(value_delta),0) from loss) inventory_loss,
 (select count(*) from items where not complete)+(select count(*) from back where not complete)+(select count(*) from gifts where not complete)+(select count(*) from loss where not complete)+(select n from missing) unknown_rows,
 (select count(*) from items where estimated)+(select count(*) from back where estimated)+(select count(*) from gifts where estimated)+(select count(*) from loss where estimated_delta<>0) estimated_rows)
 select jsonb_build_object('totals',(select to_jsonb(t) from totals t),'items',(select coalesce(jsonb_agg(to_jsonb(i) order by created_at desc,sale_id,product_id),'[]') from items i),'return_costs',(select coalesce(jsonb_agg(to_jsonb(b)),'[]') from back b),'gifts',(select coalesce(jsonb_agg(to_jsonb(g)),'[]') from gifts g),'inventory_losses',(select coalesce(jsonb_agg(to_jsonb(l)),'[]') from loss l))
$$;
create function public.app_profit_period(p_from date,p_to date,p_location text default null) returns jsonb language plpgsql stable security definer set search_path=public as $$declare base jsonb;p jsonb;t jsonb;expenses numeric;adj numeric;complete boolean;products jsonb;begin
 perform need('rep',1);if greatest(my_perm('costs'),my_perm('branch_fin'))<1 then raise exception 'عرض الأرباح يحتاج صلاحية التكاليف أو حسابات الفروع';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then raise exception 'راجع الفترة (حتى سنة)';end if;if p_location is not null then perform need_loc(p_location);end if;
 base:=_finance_base_period(p_from,p_to,p_location);p:=_profit_period(p_from,p_to,p_location);t:=p->'totals';select coalesce(sum(amount),0) into expenses from _branch_cost_rows(p_from,p_to,p_location);adj:=_branch_discount(p_from,p_to,p_location);complete:=(t->>'unknown_rows')::int=0 and abs((base->'totals'->>'unallocated_merchandise')::numeric)<0.005;
 select coalesce(jsonb_agg(x||jsonb_build_object('cogs',v.cost,'complete',v.complete,'estimated',v.estimated,'gross_profit',case when v.complete then (x->>'net_revenue')::numeric-v.cost end)),'[]') into products
 from jsonb_array_elements(base->'products') x cross join lateral(
 select coalesce(sum(cost),0) cost,coalesce(bool_and(ok),false) complete,coalesce(bool_or(est),false) estimated from(
 select (j->>'cost')::numeric cost,(j->>'complete')::boolean ok,(j->>'estimated')::boolean est from jsonb_array_elements(p->'items') j where j->>'product_id'=x->>'product_id'
 union all select -(j->>'cost')::numeric,(j->>'complete')::boolean,(j->>'estimated')::boolean from jsonb_array_elements(p->'return_costs') j where j->>'product_id'=x->>'product_id') z) v;
 return p||jsonb_build_object('products',products,'from',p_from,'to',p_to,'location',p_location,'totals',t||jsonb_build_object('net_sales',base->'totals'->'net_sales','merchandise_net',base->'totals'->'merchandise_net','shipping_net',(base->'totals'->>'shipping')::numeric-(base->'totals'->>'shipping_refund')::numeric,'discount_adjustments',adj,'expenses',expenses,'complete',complete,
 'gross_profit',case when complete then (base->'totals'->>'merchandise_net')::numeric-adj-(t->>'cogs')::numeric end,
 'operating_profit',case when complete then (base->'totals'->>'net_sales')::numeric-adj-(t->>'cogs')::numeric-(t->>'gift_cost')::numeric-(t->>'inventory_loss')::numeric-expenses end));
end$$;
create function public.app_branch_accounts(p_from date,p_to date,p_location text default null) returns jsonb language plpgsql stable security definer set search_path=public as $$declare d jsonb;begin
 perform need('branch_fin',1);perform need('rep',1);if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then raise exception 'راجع الفترة (حتى سنة)';end if;if p_location is not null then perform need_loc(p_location);end if;
 return jsonb_build_object('from',p_from,'to',p_to,'locations',(select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'name',l.name,'profit',app_profit_period(p_from,p_to,l.id),'stock',(select jsonb_build_object('qty',coalesce(sum(qty),0),'known_qty',coalesce(sum(known_qty),0),'estimated_qty',coalesce(sum(estimated_qty),0),'value',coalesce(sum(value),0)) from cost_stock where location_id=l.id)) order by l.name),'[]') from locations l where can_loc(l.id) and (p_location is null or l.id=p_location)),
 'contracts',(select coalesce(jsonb_agg(to_jsonb(c) order by starts desc),'[]') from branch_contracts c where can_loc(location_id) and (p_location is null or location_id=p_location)),
 'charges',(select coalesce(jsonb_agg(to_jsonb(c)||jsonb_build_object('actor',_wf_person(created_by)) order by created_at desc),'[]') from branch_charges c where period_from<=p_to and period_to>=p_from and can_loc(location_id) and (p_location is null or location_id=p_location)),
 'cost_rows',(select coalesce(jsonb_agg(to_jsonb(c) order by expense_date desc,location_id),'[]') from _branch_cost_rows(p_from,p_to,p_location) c),
 'tasks',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'task_no',task_no,'to_location',to_location,'state',state,'created_at',created_at)),'[]') from fulfillment_tasks where kind='transfer' and can_loc(to_location) and (p_location is null or to_location=p_location)),
 'campaigns',(select coalesce(jsonb_agg(to_jsonb(c) order by starts_at desc),'[]') from branch_campaigns c where can_loc(location_id) and (p_location is null or location_id=p_location)),
 'expenses',(select coalesce(jsonb_agg(to_jsonb(e) order by expense_date desc),'[]') from expenses e where expense_date between p_from and p_to and can_loc(location_id) and (p_location is null or location_id=p_location)),
 'audit',(select coalesce(jsonb_agg(to_jsonb(a)||jsonb_build_object('actor_name',_wf_person(actor)) order by created_at desc),'[]') from cost_audit a where location_id is not null and can_loc(location_id) and (p_location is null or location_id=p_location) and (created_at at time zone 'Africa/Cairo')::date between p_from and p_to));
end$$;

-- Preserve the base report API, then extend its expense basis with contract accruals and branch postings.
alter function public.app_finance_period(date,date,text) rename to _finance_base_period;
revoke all on function public._finance_base_period(date,date,text) from public,anon,authenticated;
create function public.app_finance_period(p_from date,p_to date,p_location text default null) returns jsonb language plpgsql stable security definer set search_path=public as $$declare d jsonb;t jsonb;ex jsonb;days jsonb;events jsonb;n numeric;adj numeric;begin
 d:=_finance_base_period(p_from,p_to,p_location);t:=d->'totals';select coalesce(sum(amount),0),coalesce(jsonb_agg(to_jsonb(x) order by expense_date desc,id),'[]') into n,ex from _branch_cost_rows(p_from,p_to,p_location) x;adj:=_branch_discount(p_from,p_to,p_location);
 select jsonb_agg(day||jsonb_build_object('expenses',(select coalesce(sum(amount),0) from _branch_cost_rows((day->>'day')::date,(day->>'day')::date,p_location))) order by day->>'day') into days from jsonb_array_elements(d->'days') day;
 select coalesce(jsonb_agg(v order by v->>'at' desc),'[]') into events from (select v from jsonb_array_elements(d->'events') v where v->>'kind'<>'expense' union all select jsonb_build_object('at',(x.expense_date::timestamp at time zone 'Africa/Cairo'),'kind','expense','ref',x.id,'actor',x.recorded_by,'location_id',x.location_id,'amount',-x.amount,'title',x.details) from _branch_cost_rows(p_from,p_to,p_location) x) q;
 return d||jsonb_build_object('totals',t||jsonb_build_object('expenses',n,'branch_discount_adjustments',adj,'adjusted_net_sales',(t->>'net_sales')::numeric-adj,'sales_less_expenses',(t->>'net_sales')::numeric-adj-n),'expenses',ex,'days',days,'events',events);
end$$;

alter table public.branch_campaigns add column channels text[] not null default array['branch'];
create function public.app_branch_campaign(p jsonb,p_reason text) returns uuid language plpgsql security definer set search_path=public as $$declare rid uuid:=coalesce(nullif(p->>'id','')::uuid,gen_random_uuid());loc text:=p->>'location_id';ids uuid[];channels text[];old jsonb;begin
 perform need('branch_fin',2);perform need_loc(loc);if length(trim(coalesce(p->>'name','')))<2 or length(trim(coalesce(p_reason,'')))<3 then raise exception 'اسم العرض وسبب التسجيل مطلوبان';end if;
 select array_agg(v::uuid) into ids from jsonb_array_elements_text(coalesce(p->'product_ids','[]')) v;
 select array_agg(v) into channels from jsonb_array_elements_text(coalesce(p->'channels','["branch"]')) v;
 if channels is null or not channels<@array['branch','whatsapp','facebook'] or (p->>'discount_kind'='percent' and (p->>'discount_value')::numeric>100) or exists(select 1 from unnest(ids) i where not exists(select 1 from products where id=i)) then raise exception 'راجع المنتجات والقنوات وقيمة الخصم';end if;
 if p->>'discount_kind'='gift' and not exists(select 1 from products where id=nullif(p->>'gift_product_id','')::uuid and active and not exists(select 1 from bundles where product_id=products.id)) then raise exception 'حدد هدية متاحة من المنتجات الفعلية';end if;
 select to_jsonb(c) into old from branch_campaigns c where c.id=rid for update;if old is not null and old->>'location_id'<>loc then raise exception 'الفرع لا يطابق العرض';end if;
 insert into branch_campaigns(id,location_id,name,starts_at,ends_at,discount_kind,discount_value,min_qty,product_ids,gift_product_id,gift_qty,active,note,created_by,channels)
 values(rid,loc,left(p->>'name',150),(p->>'starts_at')::timestamptz,(p->>'ends_at')::timestamptz,p->>'discount_kind',coalesce((p->>'discount_value')::numeric,0),coalesce((p->>'min_qty')::int,1),ids,nullif(p->>'gift_product_id','')::uuid,coalesce((p->>'gift_qty')::int,1),coalesce((p->>'active')::boolean,true),left(p->>'note',1000),auth.uid(),channels)
 on conflict(id) do update set name=excluded.name,starts_at=excluded.starts_at,ends_at=excluded.ends_at,discount_kind=excluded.discount_kind,discount_value=excluded.discount_value,min_qty=excluded.min_qty,product_ids=excluded.product_ids,gift_product_id=excluded.gift_product_id,gift_qty=excluded.gift_qty,active=excluded.active,note=excluded.note,channels=excluded.channels;
 insert into cost_audit(action,ref,location_id,before_data,after_data,reason,actor) values('campaign',rid,loc,old,p,p_reason,auth.uid());return rid;
end$$;
create function public._branch_offers(p_location text,p_items jsonb,p_channel text default 'branch') returns jsonb language sql stable security definer set search_path=public as $$
 with item as(select i.product_id,i.qty,p.price from _items(p_items) i join products p on p.id=i.product_id),
 c as(select c.*,coalesce((select sum(qty) from item where c.product_ids is null or product_id=any(c.product_ids)),0) n,
 coalesce((select sum(qty*price) from item where c.product_ids is null or product_id=any(c.product_ids)),0) subtotal from branch_campaigns c where c.location_id=p_location and c.active and c.starts_at<=now() and c.ends_at>now() and p_channel=any(c.channels) and (c.discount_kind<>'gift' or exists(select 1 from products gp where gp.id=c.gift_product_id and gp.active))),
 r as(select *,case discount_kind when 'percent' then round(subtotal*discount_value/100,2) when 'amount' then least(subtotal,discount_value) else 0 end discount from c where n>=min_qty and subtotal>0)
 select coalesce(jsonb_agg(to_jsonb(r) order by discount desc,created_at,id),'[]') from r
$$;
create function public._branch_offer_pick(p_location text,p_items jsonb,p_channel text default 'branch',p_campaign uuid default null) returns jsonb language plpgsql stable security definer set search_path=public as $$declare a jsonb:=_branch_offers(p_location,p_items,p_channel);v jsonb;begin
 if p_campaign is not null then select x into v from jsonb_array_elements(a) x where x->>'id'=p_campaign::text;if v is null then raise exception 'العرض غير متاح لهذه السلة أو القناة أو الوقت';end if;return v;end if;
 return a->0;
end$$;
create function public.app_branch_offer_quote(p_location text,p_items jsonb,p_channel text default 'branch',p_campaign uuid default null) returns jsonb language plpgsql stable security definer set search_path=public as $$begin
 if greatest(my_perm('sell'),my_perm('ord'))<2 then raise exception 'غير مسموح';end if;perform need_loc(p_location);
 return jsonb_build_object('offers',_branch_offers(p_location,p_items,p_channel),'selected',_branch_offer_pick(p_location,p_items,p_channel,p_campaign),'now',now());
end$$;
create function public._branch_link_order_sale() returns trigger language plpgsql security definer set search_path=public as $$declare c order_campaigns;begin
 if new.sale_id is not null and new.sale_id is distinct from old.sale_id then select * into c from order_campaigns where order_id=new.id;if found then insert into sale_campaigns(sale_id,campaign_id,discount,gift_qty,snapshot) values(new.sale_id,c.campaign_id,coalesce((c.snapshot->>'applied_discount')::numeric,0),case when c.snapshot->>'discount_kind'='gift' then (c.snapshot->>'gift_qty')::int else 0 end,c.snapshot) on conflict do nothing;end if;end if;return new;
end$$;
create trigger branch_order_sale_link after update of sale_id on public.orders for each row execute function public._branch_link_order_sale();

create function public.app_branch_campaign_report(p_from date,p_to date,p_location text default null) returns jsonb language plpgsql stable security definer set search_path=public as $$begin
 perform need('branch_fin',1);perform need('rep',1);if p_from is null or p_to<p_from or p_to-p_from>366 then raise exception 'راجع الفترة';end if;if p_location is not null then perform need_loc(p_location);end if;
 return (select coalesce(jsonb_agg(to_jsonb(c)||jsonb_build_object('sales',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'at',s.created_at,'total',s.total,'discount',s.discount_amount,'source',coalesce(o.channel,s.channel),'costs',_profit_sale_lines_json(s.id),'gifts',(select coalesce(jsonb_agg(to_jsonb(g)),'[]') from _profit_gifts(s.id) g)) order by s.created_at),'[]') from sale_campaigns sc join posted_sales s on s.id=sc.sale_id left join orders o on o.sale_id=s.id where sc.campaign_id=c.id and s.created_at>=p_from::timestamp at time zone 'Africa/Cairo' and s.created_at<(p_to+1)::timestamp at time zone 'Africa/Cairo'),'returns',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'sale_id',r.sale_id,'at',r.created_at,'total',r.total,'costs',(select coalesce(jsonb_agg(jsonb_build_object('product_id',i.product_id,'qty',i.qty,'cost',l.cost*i.qty/nullif(l.qty,0),'complete',l.complete,'estimated',l.estimated)),'[]') from return_items i join lateral _profit_sale_lines(r.sale_id) l on l.product_id=i.product_id where i.return_id=r.id))),'[]') from returns r join posted_sales s on s.id=r.sale_id join sale_campaigns sc on sc.sale_id=s.id where sc.campaign_id=c.id and r.status='posted' and r.created_at>=p_from::timestamp at time zone 'Africa/Cairo' and r.created_at<(p_to+1)::timestamp at time zone 'Africa/Cairo'),'comparison',jsonb_build_object('current',app_profit_period(p_from,p_to,c.location_id)->'totals','previous',app_profit_period(p_from-(p_to-p_from+1),p_from-1,c.location_id)->'totals')) order by c.starts_at desc),'[]') from branch_campaigns c where can_loc(c.location_id) and (p_location is null or c.location_id=p_location) and c.starts_at<(p_to+1)::timestamp at time zone 'Africa/Cairo' and (c.ends_at>=p_from::timestamp at time zone 'Africa/Cairo' or exists(select 1 from returns r join sale_campaigns sc on sc.sale_id=r.sale_id where sc.campaign_id=c.id and r.status='posted' and r.created_at>=p_from::timestamp at time zone 'Africa/Cairo' and r.created_at<(p_to+1)::timestamp at time zone 'Africa/Cairo')));
end$$;
create function public._profit_sale_lines_json(p_sale uuid) returns jsonb language sql stable security definer set search_path=public as $$select coalesce(jsonb_agg(to_jsonb(l)),'[]') from _profit_sale_lines(p_sale) l$$;

create or replace function public.app_transfer_correct(p_task uuid,p_item uuid,p_qty integer,p_reason text,p_request uuid) returns void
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
end$$;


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

create or replace function public.app_online_order_create(p jsonb,p_items jsonb,p_gifts jsonb,p_assignee uuid,p_request uuid) returns uuid
language plpgsql security definer set search_path=public as $$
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
end$$;





create function public._branch_guard_sale_edit() returns trigger language plpgsql security definer set search_path=public as $$begin
 if exists(select 1 from sale_campaigns where sale_id=coalesce(new.sale_id,old.sale_id)) then raise exception 'فاتورة مرتبطة بعرض محفوظ؛ استخدم الإلغاء وإصدار فاتورة جديدة لتغيير الأصناف';end if;return coalesce(new,old);
end$$;
create trigger branch_campaign_item_guard before insert or update or delete on public.sale_items for each row execute function public._branch_guard_sale_edit();

alter table public.sales drop constraint if exists sales_disc_source_check;
alter table public.sales add constraint sales_disc_source_check check(disc_source in('manual','manual_amount','manager','level','code','campaign_amount'));
create function public.app_sell_pay_v8(p_location text,p_items jsonb,p_request uuid,p_expected numeric,
 p_discount_pct numeric default 0,p_pay_method text default 'cash',p_code text default null,p_customer uuid default null,
 p_cust_name text default null,p_cust_phone text default null,p_discount_amt numeric default 0,p_gifts jsonb default null,p_channel text default 'branch',p_campaign uuid default null) returns jsonb
language plpgsql security definer set search_path=public as $$declare r jsonb;begin
 perform need('sell',2);perform need_loc(p_location);perform set_config('app.campaign',coalesce(p_campaign::text,''),true);
 r:=app_sell_pay_v7(p_location,p_items,p_request,p_expected,p_discount_pct,p_pay_method,p_code,p_customer,p_cust_name,p_cust_phone,p_discount_amt,p_gifts,p_channel);
 perform set_config('app.campaign','',true);return r;
end$$;

-- All privileged helpers and tables stay private; public RPCs enforce current roles and locations.
do $$declare r record;begin
 for r in select p.oid::regprocedure sig,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and
 (p.proname like '\_cost\_%' escape '\' or p.proname like '\_profit\_%' escape '\' or p.proname like '\_branch\_%' escape '\' or p.proname like 'app_cost_%' or p.proname in('app_profit_period','app_branch_accounts','app_branch_contract','app_branch_charge','app_branch_charge_cancel','app_branch_trip','app_branch_allocation','app_branch_allocation_cancel','app_branch_campaign','app_branch_campaign_report','app_branch_offer_quote','app_sell_pay_v8','app_finance_period')) loop
 execute 'revoke all on function '||r.sig||' from public,anon,authenticated';if r.proname like 'app_%' then execute 'grant execute on function '||r.sig||' to authenticated';end if;
 end loop;
end$$;
notify pgrst,'reload schema';
commit;
