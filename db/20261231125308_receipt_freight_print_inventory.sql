begin;
set local lock_timeout='5s';
alter table cost_receipts add column freight numeric(18,2) not null default 0 check(freight>=0);
alter table cost_receipts add column freight_method text not null default 'value' check(freight_method in('value','quantity','weight','manual'));
alter table cost_receipts add column freight_allocation jsonb not null default '[]';
alter table cost_receipts add column freight_expense_id uuid unique references expenses(id);
create function _ops_freight(p_lines jsonb,p_freight numeric,p_method text) returns jsonb language plpgsql immutable as $$declare x jsonb;total_weight numeric:=0;weight numeric;part numeric;used numeric:=0;rows jsonb:='[]';n integer;last integer;begin
 if not _ops_money(p_freight) or p_method not in('value','quantity','weight','manual') or jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines) not between 1 and 200 then raise exception 'راجع تكلفة نقل الشحنة وأصنافها وطريقة التوزيع';end if;
 if (select count(*)<>count(distinct v->>'product_id') from jsonb_array_elements(p_lines) v) then raise exception 'صنف مكرر في الشحنة';end if;
 for x in select * from jsonb_array_elements(p_lines) loop
  if (x->>'qty')::int is null or (x->>'qty')::int<=0 or (x->>'qty')::int>100000 or (x->>'unit_cost')::numeric is null or (x->>'unit_cost')::numeric<0 or (x->>'unit_cost')::numeric>1000000000 then raise exception 'راجع كمية وتكلفة شراء الصنف';end if;
  weight:=case p_method when 'quantity' then (x->>'qty')::numeric when 'weight' then (x->>'qty')::numeric*(x->>'unit_weight')::numeric when 'manual' then (x->>'freight_share')::numeric else (x->>'qty')::numeric*(x->>'unit_cost')::numeric end;
  if weight is null or weight<0 or weight>100000000000000 then raise exception 'أكمل أوزان الشحنة أو نصيب كل صنف';end if;total_weight:=total_weight+weight;
 end loop;
 if p_freight>0 and total_weight<=0 then raise exception 'التوزيع يحتاج قيمة شراء أو أوزان أو كميات موجبة';end if;
 if p_method='manual' and total_weight<>p_freight then raise exception 'مجموع الأنصبة اليدوية يجب أن يساوي النقل';end if;
 n:=0;last:=jsonb_array_length(p_lines)-1;
 for x in select * from jsonb_array_elements(p_lines) loop
  weight:=case p_method when 'quantity' then (x->>'qty')::numeric when 'weight' then (x->>'qty')::numeric*(x->>'unit_weight')::numeric when 'manual' then (x->>'freight_share')::numeric else (x->>'qty')::numeric*(x->>'unit_cost')::numeric end;
  part:=case when p_method='manual' then weight when n=last then p_freight-used when total_weight>0 then floor(p_freight*100*weight/total_weight)/100 else 0 end;
  if part<>round(part,2) then raise exception 'أنصبة النقل اليدوية بدقة القرش';end if;used:=used+part;
  rows:=rows||jsonb_build_array(x||jsonb_build_object('purchase_unit_cost',(x->>'unit_cost')::numeric,'freight_share',part,'unit_cost',round((x->>'unit_cost')::numeric+part/(x->>'qty')::numeric,9)));n:=n+1;
 end loop;return rows;
end$$;
create function app_cost_receive_v2(p_location text,p_supplier uuid,p_lines jsonb,p_freight numeric,p_method text,p_note text,p_request uuid,p_freight_expense uuid default null) returns uuid language plpgsql security definer set search_path=public as $$declare rid uuid;r cost_receipts;allocation jsonb;e expenses;begin
 perform need('costs',2);perform need('move_recv',2);perform need_loc(p_location);if p_request is null then raise exception 'رقم العملية ناقص';end if;perform pg_advisory_xact_lock(hashtext(p_request::text));select * into r from cost_receipts where request_id=p_request;if found then if r.created_by is distinct from auth.uid() or r.location_id<>p_location then raise exception 'رقم العملية مستخدم';end if;return r.id;end if;
 allocation:=_ops_freight(p_lines,p_freight,p_method);
 if p_freight_expense is not null then
  select * into e from expenses where id=p_freight_expense for update;if not found or e.location_id<>p_location or e.amount<>p_freight then raise exception 'المصروف السابق لا يطابق مخزن وقيمة النقل';end if;
  if exists(select 1 from branch_charges where expense_id=e.id and status='posted') or exists(select 1 from branch_allocations where expense_id=e.id and status='posted') then raise exception 'مصروف النقل محمل بالفعل';end if;
 end if;
 rid:=app_cost_receive(p_location,p_supplier,allocation,p_note,p_request);
 update cost_receipts set freight=p_freight,freight_method=p_method,freight_allocation=allocation,freight_expense_id=p_freight_expense where id=rid;
 insert into cost_audit(action,ref,location_id,after_data,actor,reason) values('receipt_freight',rid,p_location,jsonb_build_object('freight',p_freight,'method',p_method,'allocation',allocation,'source_expense',p_freight_expense),auth.uid(),p_note);return rid;
end$$;
create function app_inventory_value(p_location text default null,p_supplier uuid default null,p_category text default null,p_mode text default 'sale') returns jsonb language plpgsql stable security definer set search_path=public as $$declare show_cost boolean:=p_mode in('cost','both');begin
 if greatest(my_perm('valuation'),my_perm('all'),my_perm('stock'),my_perm('branch_fin'))<1 then raise exception 'غير مسموح بعرض الأرصدة';end if;if p_location is not null then perform need_loc(p_location);end if;
 if p_mode not in('sale','cost','both') or (show_cost and greatest(my_perm('costs'),my_perm('branch_fin'))<1) then raise exception 'عرض التكلفة يحتاج صلاحية التكاليف أو حسابات الفروع';end if;
 return (with rows as(select s.location_id,l.name location_name,p.id product_id,p.code,p.name,p.size_label,p.category,p.price,s.qty,coalesce(c.known_qty,0) known_qty,coalesce(c.estimated_qty,0) estimated_qty,coalesce(c.value,0) cost_value,
 (select jsonb_agg(si.supplier_id) from supplier_items si where si.product_id=p.id) supplier_ids
 from stock s join products p on p.id=s.product_id join locations l on l.id=s.location_id left join cost_stock c using(location_id,product_id)
 where can_loc(s.location_id) and (p_location is null or s.location_id=p_location) and (p_category is null or p.category=p_category) and not exists(select 1 from bundles where product_id=p.id) and (p_supplier is null or exists(select 1 from supplier_items where supplier_id=p_supplier and product_id=p.id))),
 r as(select *,qty*price sale_value,qty-known_qty unknown_qty,case when known_qty>0 then cost_value/known_qty end known_unit_cost,known_qty*price-cost_value known_potential_margin from rows)
 select jsonb_build_object('location',p_location,'mode',p_mode,'generated_at',now(),'rows',(select coalesce(jsonb_agg((case when show_cost then to_jsonb(x) else to_jsonb(x)-array['known_qty','estimated_qty','cost_value','unknown_qty','known_unit_cost','known_potential_margin'] end) order by code,location_id),'[]') from r x),
 'totals',jsonb_build_object('qty',(select coalesce(sum(qty),0) from r),'sale_value',(select coalesce(sum(sale_value),0) from r),'products',(select count(distinct product_id) from r))||case when show_cost then jsonb_build_object('cost_value',(select coalesce(sum(cost_value),0) from r),'unknown_qty',(select coalesce(sum(unknown_qty),0) from r),'estimated_qty',(select coalesce(sum(estimated_qty),0) from r),'potential_margin',case when (select coalesce(sum(unknown_qty),0) from r)=0 then (select coalesce(sum(sale_value-cost_value),0) from r) end,'known_potential_margin',(select coalesce(sum(known_potential_margin),0) from r)) else '{}' end));
end$$;
-- Printed materials are a separate physical inventory; labels already in a product cost are not charged again.
create table print_items(id uuid primary key default gen_random_uuid(),code text not null unique,name text not null,kind text not null check(kind in('label','thankyou','recipe','flyer','other')),width_mm numeric check(width_mm>0),height_mm numeric check(height_mm>0),shape text,material text,finish text,supplier_id uuid references suppliers(id),reorder_qty integer not null default 0 check(reorder_qty>=0),purchase_qty integer not null default 1 check(purchase_qty>0),purchase_price numeric(18,2) not null default 0 check(purchase_price>=0),active boolean not null default true,note text,created_by uuid,created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create table print_designs(id uuid primary key default gen_random_uuid(),item_id uuid not null references print_items(id),path text not null unique,mime text not null,note text,created_by uuid not null,created_at timestamptz not null default now());
create table print_stock(location_id text not null references locations(id),item_id uuid not null references print_items(id),qty integer not null default 0 check(qty>=0),known_qty numeric(20,9) not null default 0,value numeric(24,9) not null default 0,primary key(location_id,item_id),check(known_qty between 0 and qty and value>=0));
create table print_ops(id uuid primary key default gen_random_uuid(),kind text not null check(kind in('opening','receive','use','waste','transfer','count','prepare','pack')),from_location text not null references locations(id),to_location text references locations(id),task_id uuid references fulfillment_tasks(id),product_id uuid references products(id),product_qty integer,lines jsonb not null,cost_treatment text not null check(cost_treatment in('embedded','expense')),cost_center text not null default 'branch' check(cost_center in('branch','online','warehouse')),note text not null,event_at timestamptz not null default now(),created_by uuid not null,created_at timestamptz not null default now(),request_id uuid unique not null,charge_id uuid references branch_charges(id));
create unique index print_pack_once on print_ops(task_id) where kind='pack';
create table print_movements(id bigint generated by default as identity primary key,op_id uuid not null references print_ops(id),location_id text not null references locations(id),item_id uuid not null references print_items(id),qty integer not null,known_delta numeric(20,9) not null,value_delta numeric(24,9) not null,created_at timestamptz not null default now());
create table print_product_links(item_id uuid not null references print_items(id),product_id uuid not null references products(id),qty integer not null check(qty>0),primary key(item_id,product_id));
create table print_order_rules(item_id uuid primary key references print_items(id),qty integer not null check(qty>0),active boolean not null default true);
create table print_alert_state(location_id text not null references locations(id),item_id uuid not null references print_items(id),level integer not null check(level in(0,1,2)),updated_at timestamptz not null default now(),primary key(location_id,item_id));
alter table branch_charges add column cost_complete boolean not null default true;
alter table branch_charges add column cost_estimated boolean not null default false;
alter table branch_charges add column print_op_id uuid references print_ops(id);
do $$declare t text;begin foreach t in array array['print_items','print_designs','print_stock','print_ops','print_movements','print_product_links','print_order_rules','print_alert_state'] loop execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from public,anon,authenticated',t);end loop;end$$;
create function _ops_print_alert(p_location text,p_item uuid) returns void language plpgsql security definer set search_path=public as $$declare item print_items;q integer;level integer;old integer;recipient record;begin
 select * into item from print_items where id=p_item;if not found or not item.active then return;end if;select qty into q from print_stock where location_id=p_location and item_id=p_item;if not found then return;end if;
 level:=case when q=0 then 2 when q<=item.reorder_qty then 1 else 0 end;select s.level into old from print_alert_state s where location_id=p_location and item_id=p_item for update;
 insert into print_alert_state values(p_location,p_item,level,now()) on conflict(location_id,item_id) do update set level=excluded.level,updated_at=now();
 if level=0 or coalesce(old,0)=level then return;end if;
 for recipient in select p.user_id from profiles p left join jobs j on j.key=p.job where p.active and (p.role='manager' or (coalesce((coalesce(p.perms,j.perms)->>'prints')::int,0)>=1 and (coalesce(j.all_locs,false) or '*'=any(p.locs) or p_location=any(p.locs) or p.location_id=p_location))) loop
  insert into notifications(kind,topic,title,body,ref,location_id,target_user,audience,actor_user_id,actor_name,channel) values('prints','prints',case when level=2 then 'نفاد مطبوع: ' else 'إعادة طباعة قريبًا: ' end||item.name,'الرصيد '||q||' قطعة · حد إعادة الطباعة '||item.reorder_qty,p_item,p_location,recipient.user_id,'user',auth.uid(),my_name(),'inapp');
 end loop;
end$$;
create function _ops_print_move(p_op uuid,p_loc text,p_item uuid,p_qty integer,p_unit_cost numeric default null,p_known_ratio numeric default null) returns jsonb language plpgsql security definer set search_path=public as $$declare s print_stock;k numeric:=0;v numeric:=0;begin
 insert into print_stock(location_id,item_id) values(p_loc,p_item) on conflict do nothing;select * into s from print_stock where location_id=p_loc and item_id=p_item for update;
 if p_qty=0 then perform _ops_print_alert(p_loc,p_item);return jsonb_build_object('value',0,'known',0,'qty',0,'complete',true);end if;if s.qty+p_qty<0 then raise exception 'رصيد المطبوع لا يكفي';end if;
 if p_qty<0 then k:=round(abs(p_qty)*s.known_qty/nullif(s.qty,0),9);v:=round(abs(p_qty)*s.value/nullif(s.qty,0),9);else
  if p_unit_cost is not null then if p_unit_cost<0 or p_unit_cost>1000000000 then raise exception 'تكلفة المطبوع غير صحيحة';end if;k:=round(p_qty*coalesce(p_known_ratio,1),9);v:=round(p_qty*p_unit_cost,9);end if;
 end if;
 update print_stock set qty=s.qty+p_qty,known_qty=case when s.qty+p_qty=0 then 0 else greatest(0,least(s.qty+p_qty,s.known_qty+sign(p_qty)*k)) end,value=case when s.qty+p_qty=0 then 0 else greatest(0,s.value+sign(p_qty)*v) end where location_id=p_loc and item_id=p_item;
 insert into print_movements(op_id,location_id,item_id,qty,known_delta,value_delta) values(p_op,p_loc,p_item,p_qty,sign(p_qty)*k,sign(p_qty)*v);
 perform _ops_print_alert(p_loc,p_item);return jsonb_build_object('value',v,'known',k,'qty',abs(p_qty),'complete',abs(k-abs(p_qty))<0.00000001);
end$$;
create function app_print_item_save(p jsonb,p_links jsonb,p_rule jsonb,p_reason text) returns uuid language plpgsql security definer set search_path=public as $$declare rid uuid:=coalesce(nullif(p->>'id','')::uuid,gen_random_uuid());old print_items;x jsonb;loc record;begin
 perform need('prints',2);if not _ops_money(coalesce((p->>'purchase_price')::numeric,0)) or (nullif(p->>'width_mm','') is not null and not ((p->>'width_mm')::numeric between 0.01 and 100000)) or (nullif(p->>'height_mm','') is not null and not ((p->>'height_mm')::numeric between 0.01 and 100000)) then raise exception 'راجع تكلفة المطبوع ومقاساته';end if;if length(trim(coalesce(p->>'name','')))<2 or length(trim(coalesce(p->>'code','')))<1 or length(trim(coalesce(p_reason,'')))<3 then raise exception 'اسم وكود المطبوع وسبب التسجيل مطلوبون';end if;
 select * into old from print_items where id=rid for update;
 insert into print_items(id,code,name,kind,width_mm,height_mm,shape,material,finish,supplier_id,reorder_qty,purchase_qty,purchase_price,active,note,created_by)
 values(rid,upper(trim(p->>'code')),trim(p->>'name'),p->>'kind',nullif(p->>'width_mm','')::numeric,nullif(p->>'height_mm','')::numeric,p->>'shape',p->>'material',p->>'finish',nullif(p->>'supplier_id','')::uuid,coalesce((p->>'reorder_qty')::int,0),coalesce((p->>'purchase_qty')::int,1),coalesce((p->>'purchase_price')::numeric,0),coalesce((p->>'active')::boolean,true),p->>'note',auth.uid())
 on conflict(id) do update set code=excluded.code,name=excluded.name,kind=excluded.kind,width_mm=excluded.width_mm,height_mm=excluded.height_mm,shape=excluded.shape,material=excluded.material,finish=excluded.finish,supplier_id=excluded.supplier_id,reorder_qty=excluded.reorder_qty,purchase_qty=excluded.purchase_qty,purchase_price=excluded.purchase_price,active=excluded.active,note=excluded.note,updated_at=now();
 if p_links is not null then delete from print_product_links where item_id=rid;for x in select * from jsonb_array_elements(p_links) loop insert into print_product_links values(rid,(x->>'product_id')::uuid,(x->>'qty')::int);end loop;end if;
 if p_rule is not null then insert into print_order_rules values(rid,(p_rule->>'qty')::int,coalesce((p_rule->>'active')::boolean,false)) on conflict(item_id) do update set qty=excluded.qty,active=excluded.active;end if;
 insert into cost_audit(action,ref,before_data,after_data,reason,actor) values('print_item',rid,to_jsonb(old),p,p_reason,auth.uid());
 for loc in select location_id from print_stock where item_id=rid loop perform _ops_print_alert(loc.location_id,rid);end loop;return rid;
end$$;
create function app_print_artwork(p_item uuid,p_path text,p_mime text,p_note text) returns uuid language plpgsql security definer set search_path=public as $$declare rid uuid;begin
 perform need('prints',2);if not exists(select 1 from print_items where id=p_item) or p_path not like p_item::text||'/%' or p_path like '%..%' or p_mime not in('image/jpeg','image/png','image/webp','application/pdf') then raise exception 'ملف التصميم غير صالح';end if;
 insert into print_designs(item_id,path,mime,note,created_by) values(p_item,p_path,p_mime,p_note,auth.uid()) returning id into rid;return rid;
end$$;
create function app_print_operation(p jsonb,p_lines jsonb,p_request uuid) returns uuid language plpgsql security definer set search_path=public as $$declare rid uuid;old print_ops;k text:=p->>'kind';loc text:=p->>'from_location';dest text:=nullif(p->>'to_location','');tid uuid:=nullif(p->>'task_id','')::uuid;t fulfillment_tasks;lines jsonb:=p_lines;x jsonb;mv jsonb;qty integer;total numeric:=0;complete boolean:=true;treatment text:=coalesce(p->>'cost_treatment','embedded');center text:=coalesce(p->>'cost_center','branch');ch uuid;pid uuid:=nullif(p->>'product_id','')::uuid;pq integer:=coalesce((p->>'product_qty')::int,0);begin
 if my_role() is null or p_request is null then raise exception 'غير مسموح أو رقم العملية ناقص';end if;perform pg_advisory_xact_lock(hashtext(p_request::text));select * into old from print_ops where request_id=p_request;if found then if old.created_by is distinct from auth.uid() then raise exception 'رقم العملية مستخدم';end if;return old.id;end if;
 if k='pack' then
  select * into t from fulfillment_tasks where id=tid for update;if not found or t.kind<>'order' or not _wf_allowed(t) or t.state not in('queued','partial','dispatched') then raise exception 'الطلب غير متاح للتجهيز';end if;
  if (select status from orders where id=t.order_id) not in('confirmed','out_for_delivery') then raise exception 'الطلب غير معتمد أو مغلق';end if;
  select * into old from print_ops where task_id=tid and kind='pack';if found then return old.id;end if;loc:=t.from_location;dest:=null;treatment:='expense';center:='online';
 else perform need('prints',2);perform need_loc(loc);end if;
 if k not in('opening','receive','use','waste','transfer','count','prepare','pack') or length(trim(coalesce(p->>'note','')))<3 or (k='transfer' and (dest is null or dest=loc)) then raise exception 'راجع نوع الحركة والمخزن والبيان';end if;if dest is not null then perform need_loc(dest);end if;
 if k='prepare' then if pq<=0 or not exists(select 1 from products where id=pid) then raise exception 'حدد المنتج وعدد العبوات المجهزة';end if;
  select jsonb_agg(jsonb_build_object('item_id',l.item_id,'qty',l.qty*pq)) into lines from print_product_links l where l.product_id=pid;if lines is null then raise exception 'اربط الاستيكر بالمنتج وحدد الاستهلاك أولًا';end if;treatment:='embedded';
 end if;
 if k in('waste','count') then treatment:='expense';end if;if k='opening' then perform need('prints',3);treatment:='embedded';end if;
 if jsonb_typeof(lines)<>'array' or jsonb_array_length(lines) not between 1 and 200 or (select count(*)<>count(distinct v->>'item_id') from jsonb_array_elements(lines) v) then raise exception 'حدد المطبوعات دون تكرار';end if;
 insert into print_ops(kind,from_location,to_location,task_id,product_id,product_qty,lines,cost_treatment,cost_center,note,created_by,request_id) values(k,loc,dest,tid,pid,nullif(pq,0),lines,treatment,center,p->>'note',auth.uid(),p_request) returning id into rid;
 -- Consistent locking order for multi-item/transfer operations.
 perform 1 from print_stock where (location_id=loc or location_id=dest) and item_id in(select (v->>'item_id')::uuid from jsonb_array_elements(lines) v) order by location_id,item_id for update;
 for x in select * from jsonb_array_elements(lines) order by value->>'item_id' loop
  qty:=(x->>'qty')::integer;if qty is null or qty<0 or qty>10000000 or (k not in('count','opening') and qty=0) or not exists(select 1 from print_items where id=(x->>'item_id')::uuid and active) then raise exception 'المطبوع أو الكمية غير صحيح';end if;
  if k in('receive','opening') then if k='opening' and exists(select 1 from print_movements where location_id=loc and item_id=(x->>'item_id')::uuid) then raise exception 'رصيد افتتاحي مسجل بالفعل؛ استخدم الجرد للتصحيح';end if;if nullif(x->>'unit_cost','') is null then raise exception 'أدخل تكلفة قطعة المطبوع المستلمة';end if;mv:=_ops_print_move(rid,loc,(x->>'item_id')::uuid,qty,(x->>'unit_cost')::numeric);
  elsif k='count' then perform need('prints',3);qty:=(x->>'qty')::integer-coalesce((select s.qty from print_stock s where s.location_id=loc and s.item_id=(x->>'item_id')::uuid),0);mv:=_ops_print_move(rid,loc,(x->>'item_id')::uuid,qty,nullif(x->>'unit_cost','')::numeric);
  else mv:=_ops_print_move(rid,loc,(x->>'item_id')::uuid,-qty);
   if k='transfer' then perform _ops_print_move(rid,dest,(x->>'item_id')::uuid,qty,(mv->>'value')::numeric/qty,(mv->>'known')::numeric/qty);end if;
  end if;
  if k not in('opening','receive','transfer') and qty<>0 then total:=total+(case when k='count' then -sign(qty) else 1 end)*(mv->>'value')::numeric;complete:=complete and (mv->>'complete')::boolean;end if;
 end loop;
 if treatment='expense' and k not in('opening','receive','transfer') then
  insert into branch_charges(location_id,category,amount,period_from,period_to,mode,note,created_by,request_id,cost_center,source_channel,cost_complete,print_op_id)
  values(loc,'other',round(total,2),_cairo_today(),_cairo_today(),'additional','استهلاك مطبوعات: '||(p->>'note'),auth.uid(),gen_random_uuid(),center,case when t.order_id is not null then (select channel from orders where id=t.order_id) end,complete,rid) returning id into ch;
  update print_ops set charge_id=ch where id=rid;
 end if;
 insert into cost_audit(action,ref,location_id,after_data,actor,reason) values('print_'||k,rid,loc,jsonb_build_object('lines',lines,'value',total,'complete',complete,'treatment',treatment,'center',center),auth.uid(),p->>'note');return rid;
end$$;
create function app_print_catalog(p_location text default null) returns jsonb language plpgsql stable security definer set search_path=public as $$declare costs boolean:=greatest(my_perm('costs'),my_perm('branch_fin'))>=1 or my_perm('prints')>=2;begin
 perform need('prints',1);if p_location is not null then perform need_loc(p_location);end if;
 return jsonb_build_object('items',(select coalesce(jsonb_agg(case when costs then to_jsonb(i) else to_jsonb(i)-array['purchase_qty','purchase_price'] end order by code),'[]') from print_items i),
 'stock',(select coalesce(jsonb_agg(case when costs then to_jsonb(s) else to_jsonb(s)-array['known_qty','value'] end),'[]') from print_stock s where can_loc(location_id) and (p_location is null or location_id=p_location)),
 'links',(select coalesce(jsonb_agg(to_jsonb(l)),'[]') from print_product_links l),'rules',(select coalesce(jsonb_agg(to_jsonb(r)),'[]') from print_order_rules r),'designs',(select coalesce(jsonb_agg(to_jsonb(d) order by created_at desc),'[]') from print_designs d),
 'operations',(select coalesce(jsonb_agg(case when costs then to_jsonb(o)||jsonb_build_object('actor',_wf_person(o.created_by)) else to_jsonb(o)-'lines'||jsonb_build_object('actor',_wf_person(o.created_by)) end order by created_at desc),'[]') from print_ops o where can_loc(from_location) and (to_location is null or can_loc(to_location)) and (p_location is null or from_location=p_location or to_location=p_location)),'can_cost',costs);
end$$;
create function app_print_pack_choices(p_task uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$declare t fulfillment_tasks;begin
 select * into t from fulfillment_tasks where id=p_task;if not found or not _wf_allowed(t) or t.kind<>'order' then raise exception 'غير مسموح';end if;
 return jsonb_build_object('task_id',t.id,'location_id',t.from_location,'packed',(select id from print_ops where task_id=t.id and kind='pack'),'items',(select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'code',i.code,'name',i.name,'available',coalesce(s.qty,0),'default_qty',case when r.active then r.qty else 0 end) order by i.code),'[]') from print_items i left join print_stock s on s.item_id=i.id and s.location_id=t.from_location left join print_order_rules r on r.item_id=i.id where i.active and i.kind<>'label'));
end$$;
-- Private versioned artwork. No public URL, replacement, or deletion policy.
do $$begin if to_regclass('storage.buckets') is not null then
 insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('pos-print-artworks','pos-print-artworks',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf']) on conflict(id) do nothing;
 execute $p$create policy pos_print_artwork_read on storage.objects for select to authenticated using(bucket_id='pos-print-artworks' and (select public.my_perm('prints'))>=1)$p$;
 execute $p$create policy pos_print_artwork_insert on storage.objects for insert to authenticated with check(bucket_id='pos-print-artworks' and (select public.my_perm('prints'))>=2)$p$;
end if;end$$;
do $$declare r record;begin for r in select p.oid::regprocedure sig,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (p.proname like '\_ops\_%' escape '\' or p.proname like 'app_print_%' or p.proname in('app_cost_receive_v2','app_inventory_value')) loop execute 'revoke all on function '||r.sig||' from public,anon,authenticated';if r.proname like 'app_%' then execute 'grant execute on function '||r.sig||' to authenticated';end if;end loop;end$$;
notify pgrst,'reload schema';
commit;
