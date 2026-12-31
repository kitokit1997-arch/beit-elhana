begin;
create function pg_temp.ok(v boolean,msg text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'TEST FAILED: %',msg;end if;end$$;
create function pg_temp.no(q text,msg text) returns void language plpgsql as $$begin begin execute q;exception when others then return;end;raise exception 'TEST FAILED: %',msg;end$$;
insert into locations(id,name) values('br','فرع تجربة'),('outside','غير مسموح');
insert into jobs(key,name,all_locs,perms) values('gm','مدير',true,'{}'),('picker','موظف',false,'{}');
insert into profiles(user_id,username,role,job,location_id,locs,full_name) values('11111111-1111-4111-8111-111111111111','manager','manager','gm','main','{main}','مدير'),('22222222-2222-4222-8222-222222222222','picker','branch','picker','br','{br}','موظف');
insert into products(id,code,name,size_label,price) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','001','زيت','500 مل',100),('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','002','طحينة','عبوة',50);
insert into customers(user_id,name,phone,code) values('55555555-5555-4555-8555-555555555555','عميل اختبار','01012345678','COPSTEST');
insert into app_settings(key,value) values('site_shipping_zones','{"القاهرة":{"fee":74,"areas":[]}}');
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
create temporary table ot(k text primary key,id uuid);
-- Freight allocations conserve every cent and become part of actual stock value only once.
select pg_temp.ok((select sum((x->>'freight_share')::numeric)=100 from jsonb_array_elements(_ops_freight('[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":10,"unit_cost":40},{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2","qty":10,"unit_cost":20}]',100,'value')) x),'freight cents');
select pg_temp.no($q$select _ops_freight('[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":10,"unit_cost":40,"freight_share":90}]',100,'manual')$q$,'unbalanced freight');
insert into ot select 'receipt',app_cost_receive_v2('main',null,'[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":20,"unit_cost":40},{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2","qty":20,"unit_cost":20}]',100,'value','استلام اختبار',gen_random_uuid());
select pg_temp.ok(abs((select sum(value) from cost_stock)-1300)<0.000001,'freight inventory value');
select pg_temp.ok((app_inventory_value('main',null,null,'both')->'totals'->>'cost_value')::numeric between 1299.999999 and 1300.000001,'valuation uses actual stock');
-- Assignment alone grants only the assigned invoice/order, with no global finance permissions.
do $$declare o uuid;t uuid;s uuid;x jsonb;begin
 o:=app_online_order_create('{"channel":"whatsapp","name":"عميل اختبار","phone":"01012345678","governorate":"القاهرة","address":"عنوان اختبار بالتفصيل","shipping":0,"discount":0,"location":"main"}','[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":2}]','[]','22222222-2222-4222-8222-222222222222',gen_random_uuid());insert into ot values('order',o);select id into t from fulfillment_tasks where order_id=o;insert into ot values('task',t);
 perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
 perform pg_temp.ok(app_bill_get('order',o)->>'id'=o::text,'assigned worker packing document');
 perform app_fulfillment_dispatch(t,null,gen_random_uuid());select sale_id into s from orders where id=o;insert into ot values('online-sale',s);
 perform pg_temp.ok(app_bill_get('sale',s)->>'id'=s::text,'assigned worker final invoice');
 perform pg_temp.no($q$select app_collections_period(_cairo_today(),_cairo_today(),null)$q$,'worker cannot read finance');
 perform set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
 perform pg_temp.ok((_ops_collection(o)->>'status')='unconfirmed','shipping never confirms collection');
 perform pg_temp.ok((_ops_close_money(_cairo_today(),_cairo_today(),null,'main')->>'cash')::numeric=0,'online cash method never enters drawer');
end$$;
do $$declare o uuid:=(select id from ot where k='order');acc uuid;bank uuid;r uuid:=gen_random_uuid();e uuid;begin
 select id into acc from collection_accounts where location_id='main' and method='cash';
 perform app_collection_account_save(jsonb_build_object('id',acc,'name','درج المخزن','location_id','main','method','cash','holder_id','22222222-2222-4222-8222-222222222222'),'تحديد مسؤول الدرج');
 bank:=app_collection_account_save('{"name":"حساب إنستاباي","location_id":"main","method":"instapay"}','حساب فعلي');insert into ot values('bank',bank);insert into ot values('drawer',acc);
 e:=app_collection_record(jsonb_build_object('order_id',o,'account_id',acc,'amount',60,'event_at',now(),'note','استلام نقدي فعلي'),r);insert into ot values('cash-entry',e);
 perform pg_temp.ok(app_collection_record(jsonb_build_object('order_id',o,'account_id',acc,'amount',60),r)=e,'collection retry identity');
 perform pg_temp.ok((_ops_close_money(_cairo_today(),_cairo_today(),'11111111-1111-4111-8111-111111111111','main')->>'cash')::numeric=0,'drawer credit goes to holder not recorder');
 perform pg_temp.ok((_ops_close_money(_cairo_today(),_cairo_today(),'22222222-2222-4222-8222-222222222222','main')->>'cash')::numeric=60,'actual holder drawer credited');
 perform app_collection_carrier(o,140,now(),'رقم شحن','تحصيل مؤكد لدى الشركة',gen_random_uuid());
 perform pg_temp.ok((_ops_collection(o)->>'carrier_held')::numeric=140,'carrier funds held separately');
 perform app_collection_record(jsonb_build_object('order_id',o,'account_id',bank,'amount',140,'fee',10,'from_carrier',true,'event_at',now(),'note','تسوية شركة الشحن'),gen_random_uuid());
 perform pg_temp.ok((_ops_collection(o)->>'status')='paid' and (_ops_collection(o)->>'carrier_held')::numeric=0,'settlement paid and carrier balance cleared');
 perform pg_temp.ok((_ops_close_money(_cairo_today(),_cairo_today(),null,'main')->>'instapay')::numeric=130,'fee withheld from actual transfer');
 perform pg_temp.ok((select count(*)=1 and sum(amount)=10 from branch_charges where cost_center='online' and category='shipping'),'carrier fee expense once');
 perform pg_temp.no(format('select app_collection_record(%L,%L)',jsonb_build_object('order_id',o,'account_id',acc,'amount',1,'event_at',now(),'note','زيادة غير صحيحة'),gen_random_uuid()),'cannot collect more than due');
 perform app_sale_void((select id from ot where k='online-sale'),'إلغاء بعد التحصيل');
 perform pg_temp.ok((_ops_collection(o)->>'refund_due')::numeric=200,'void creates refund due without inventing cash refund');
 perform app_collection_record(jsonb_build_object('order_id',o,'account_id',acc,'direction','refund','amount',60,'event_at',now(),'note','رد نقدي فعلي'),gen_random_uuid());
 perform app_collection_record(jsonb_build_object('order_id',o,'account_id',bank,'direction','refund','amount',140,'event_at',now(),'note','رد تحويل فعلي'),gen_random_uuid());
 perform pg_temp.ok((_ops_collection(o)->>'status')='refunded','refunds separately confirmed');
end$$;
select app_collections_period(_cairo_today(),_cairo_today(),'main');
select app_my_close(_cairo_today(),_cairo_today(),null,'main');
select app_day_close('main',_cairo_today());
-- Expense payment destination is separate from the cost center and immutable account history.
do $$declare bank uuid:=(select id from ot where k='bank');cash uuid:=(select id from ot where k='drawer');req uuid:=gen_random_uuid();eid uuid;before_cash numeric;begin
 before_cash:=(_ops_close_money(_cairo_today(),_cairo_today(),null,'main')->>'cash_due')::numeric;
 eid:=app_expense_add_v2('main',20,'shipping','نقل إلكتروني',req,'warehouse','instapay',bank);
 perform pg_temp.ok(eid=app_expense_add_v2('main',20,'shipping','نقل إلكتروني',req,'warehouse','instapay',bank),'expense retry no duplicate');
 perform pg_temp.ok((_ops_close_money(_cairo_today(),_cairo_today(),null,'main')->>'cash_due')::numeric=before_cash,'electronic expense not deducted from cash');
 perform app_expense_add_v2('main',7,'shipping','نقل نقدي',gen_random_uuid(),'warehouse','cash',cash);
 perform pg_temp.ok((_ops_close_money(_cairo_today(),_cairo_today(),null,'main')->>'cash_due')::numeric=before_cash-7,'cash expense reduces actual drawer');
 perform pg_temp.ok((_ops_close_money(_cairo_today(),_cairo_today(),'22222222-2222-4222-8222-222222222222','main')->>'expenses')::numeric=7,'drawer holder pays recorded expense');
 perform pg_temp.no(format('select app_collection_account_save(%L,%L)',jsonb_build_object('id',cash,'name','تغيير مسؤول','location_id','main','method','cash','holder_id','11111111-1111-4111-8111-111111111111'),'تغيير بعد الحركة'),'cannot rewrite drawer ownership history');
 perform pg_temp.ok((app_day_close('main',_cairo_today())->>'expenses_total')::numeric=7,'day close cash expenses only');
end$$;
do $$declare r uuid;begin
 select id into r from collection_entries where direction='refund' and account_id=(select id from ot where k='bank');
 perform app_collection_cancel(r,'تصحيح رد تحويل');
 perform pg_temp.ok((select canceled_at is not null from collection_entries where id=r),'collection cancel retains original');
end$$;
-- Printed quantity ledger, costs, transfer value, and hysteresis notifications.
do $$declare i uuid;ops uuid;events integer;begin
 i:=app_print_item_save('{"code":"P-001","name":"استيكر زيت","kind":"label","width_mm":80,"height_mm":50,"reorder_qty":20,"purchase_qty":100,"purchase_price":100}','[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":1}]',null,'إضافة استيكر');insert into ot values('print',i);
 perform app_print_operation('{"kind":"receive","from_location":"main","note":"استلام مطبوعات"}',jsonb_build_array(jsonb_build_object('item_id',i,'qty',100,'unit_cost',1)),gen_random_uuid());
 perform app_print_operation('{"kind":"prepare","from_location":"main","product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","product_qty":81,"note":"تجهيز عبوات"}','[]',gen_random_uuid());
 perform pg_temp.ok((select qty=19 and value=19 from print_stock where location_id='main' and item_id=i),'labels consumed at packing not sale');
 select count(*) into events from notifications where kind='prints';
 perform app_print_operation('{"kind":"use","from_location":"main","note":"استخدام استيكر"}',jsonb_build_array(jsonb_build_object('item_id',i,'qty',5)),gen_random_uuid());
 perform pg_temp.ok((select count(*)=events from notifications where kind='prints'),'no repeated low alert');
 perform app_print_operation('{"kind":"use","from_location":"main","note":"انتهاء الاستيكر"}',jsonb_build_array(jsonb_build_object('item_id',i,'qty',14)),gen_random_uuid());
 perform pg_temp.ok((select count(*)=events+1 from notifications where kind='prints'),'zero alert once');
 perform app_print_operation('{"kind":"receive","from_location":"main","note":"إعادة الطباعة"}',jsonb_build_array(jsonb_build_object('item_id',i,'qty',100,'unit_cost',2)),gen_random_uuid());
 perform app_print_operation('{"kind":"transfer","from_location":"main","to_location":"br","note":"تحويل استيكرات"}',jsonb_build_array(jsonb_build_object('item_id',i,'qty',10)),gen_random_uuid());
 perform pg_temp.ok((select sum(value)=200 and sum(qty)=100 from print_stock where item_id=i),'print transfer preserves quantity and value');
 perform pg_temp.ok(not exists(select 1 from branch_charges where print_op_id is not null),'embedded label cost not charged again');
 perform app_print_operation('{"kind":"waste","from_location":"main","note":"تالف طباعة"}',jsonb_build_array(jsonb_build_object('item_id',i,'qty',2)),gen_random_uuid());
 perform pg_temp.ok((select sum(amount)=4 from branch_charges where print_op_id is not null),'printed wastage cost once');
 perform pg_temp.no(format('select app_print_operation(%L,%L,%L)','{"kind":"use","from_location":"main","note":"أكثر من الرصيد"}',jsonb_build_array(jsonb_build_object('item_id',i,'qty',1000)),gen_random_uuid()),'print shortage atomic');
end$$;
select app_print_catalog(null);
select pg_temp.ok(not has_table_privilege('authenticated','collection_entries','select') and not has_table_privilege('authenticated','print_stock','select'),'private ledgers');

-- Daily wages follow actual task minutes. Receiving belongs to warehouse service, not inventory.
insert into staff_pay(user_id,month,base,pay_mode,daily_rate,sale_pct,off_days,track_from) values('22222222-2222-4222-8222-222222222222',date_trunc('month',_cairo_today())::date,0,'daily',300,0,'{}',_cairo_today());
insert into attendance(user_id,day,in_at) values('22222222-2222-4222-8222-222222222222',_cairo_today(),now());
select app_work_config('22222222-2222-4222-8222-222222222222',_cairo_today(),480,26,'ساعات وأجر يوم معتمد');
do $$declare id uuid;wd uuid;x jsonb;cid uuid;g uuid;before_value numeric;begin
 select sum(value) into before_value from cost_stock;
 for x in select * from jsonb_array_elements('[{"activity":"retail","minutes":240,"label":"بيع فاميلي مول"},{"activity":"receiving","minutes":60,"label":"استلام مورد"},{"activity":"transfer","minutes":120,"label":"صرف جود بازار","target_location":"br"},{"activity":"online","minutes":60,"label":"تجهيز واتساب","source_channel":"whatsapp"}]') loop
  id:=app_work_task_save(x||jsonb_build_object('assigned_to','22222222-2222-4222-8222-222222222222','source_location','main','work_day',_cairo_today()),gen_random_uuid());
  perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
  perform app_work_finish(id,(x->>'minutes')::int,null,null,'تم التنفيذ الفعلي',gen_random_uuid());
  perform set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
 end loop;
 wd:=app_work_approve('22222222-2222-4222-8222-222222222222',_cairo_today(),'اعتماد التوزيع الفعلي',gen_random_uuid(),null);
 perform pg_temp.ok((select sum(amount)=300 from branch_charges where work_day_id=wd and status='posted'),'day wage conserved once');
 perform pg_temp.ok((select sum(amount)=37.5 from branch_charges where work_day_id=wd and cost_center='warehouse' and status='posted'),'receiving wage warehouse service');
 perform pg_temp.ok((select sum(amount)=75 from branch_charges where work_day_id=wd and location_id='br' and status='posted'),'destination pays only actual time');
 perform pg_temp.ok((select sum(value)=before_value from cost_stock),'receiving labor never capitalized');
 perform pg_temp.no(format('select app_work_finish(%L,5,null,null,%L,%L)',id,'تعديل بعد الاعتماد',gen_random_uuid()),'approved tasks cannot change');
 select c.id into cid from branch_charges c where c.work_day_id=wd and cost_center='warehouse';
 g:=app_ops_allocate(jsonb_build_object('total',37.5,'from',_cairo_today(),'to',_cairo_today(),'category','wages','source_charge_id',cid,'note','توزيع خدمة المخزن','method','manual','parts',jsonb_build_array(jsonb_build_object('location_id','main','cost_center','branch','amount',15),jsonb_build_object('location_id','br','cost_center','branch','amount',22.5))),gen_random_uuid());
 perform pg_temp.ok((select sum(amount)=300 from _ops_cost_rows(_cairo_today(),_cairo_today(),null) where category='wages'),'warehouse source replaced, no duplicate wage');
 perform pg_temp.no($q$select app_work_reopen('22222222-2222-4222-8222-222222222222',_cairo_today(),'تعديل يوم موزع')$q$,'cannot orphan wage distribution');
 perform app_branch_allocation_cancel(g,'إلغاء توزيع الخدمة');
 perform app_work_reopen('22222222-2222-4222-8222-222222222222',_cairo_today(),'تصحيح يوم العمل');
 perform pg_temp.ok((select coalesce(sum(amount),0)=0 from _ops_cost_rows(_cairo_today(),_cairo_today(),null) where category='wages'),'reopen reverses wage allocations with audit');
end$$;
select app_work_report(_cairo_today(),_cairo_today(),'22222222-2222-4222-8222-222222222222');
-- Same warehouse source does not make online revenue a local branch sale.
do $$declare o uuid;t uuid;s uuid;begin
 perform app_sell_pay_v8('main','[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":1}]',gen_random_uuid(),100);
 o:=app_online_order_create('{"channel":"facebook","name":"عميل اختبار","phone":"01012345678","governorate":"القاهرة","address":"عنوان اختبار بالتفصيل","shipping":0,"discount":0,"location":"main"}','[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":1}]','[]',auth.uid(),gen_random_uuid());
 select id into t from fulfillment_tasks where order_id=o;perform app_fulfillment_dispatch(t,null,gen_random_uuid());
 perform pg_temp.ok((app_finance_period_v2(_cairo_today(),_cairo_today(),'main','branch',null)->'totals'->>'net_sales')::numeric=100,'branch excludes online warehouse fulfillment');
 perform pg_temp.ok((app_finance_period_v2(_cairo_today(),_cairo_today(),'main','online',null)->'totals'->>'net_sales')::numeric=100,'online center includes its actual sales');
 perform pg_temp.ok((app_profit_period(_cairo_today(),_cairo_today(),'main')->'totals'->>'net_sales')::numeric=100,'branch profit default local only');
end$$;
-- Allocation rules retain exact cents, weights and source privacy.
do $$declare gid uuid;val numeric;method text;parts jsonb;begin
 for method in select unnest(array['percent','equal','sales']) loop
 parts:=case when method='percent' then '[{"location_id":"main","cost_center":"branch","percent":25},{"location_id":"main","cost_center":"online","percent":75}]'::jsonb else '[{"location_id":"main","cost_center":"branch"},{"location_id":"main","cost_center":"online"}]'::jsonb end;
 gid:=app_ops_allocate(jsonb_build_object('total',10.01,'from',_cairo_today(),'to',_cairo_today(),'category','other','note','توزيع اختبار دقيق','method',method,'parts',parts),gen_random_uuid());
 perform pg_temp.ok((select sum((a->>'amount')::numeric)=10.01 from branch_allocations b,jsonb_array_elements(b.parts) a where b.id=gid),'allocation exact total '||method);
 if method='percent' then perform pg_temp.ok((select (ba.parts->0->>'amount')::numeric=2.50 from branch_allocations ba where ba.id=gid),'percent conserved cents');end if;
 perform app_branch_allocation_cancel(gid,'إنهاء اختبار قاعدة');
 end loop;
end$$;
-- A stock-only employee cannot retrieve costs via valuation or printed catalogue.
update jobs set perms='{"valuation":1,"prints":1,"work":1}' where key='picker';
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select pg_temp.ok(not (app_inventory_value('br',null,null,'sale')->'totals' ? 'cost_value'),'sale-only inventory hides costs');
select pg_temp.no($q$select app_inventory_value('br',null,null,'both')$q$,'cost mode requires financial permission');
select pg_temp.ok(not has_table_privilege('authenticated','collection_entries','select'),'collections private table');
select pg_temp.ok(not has_function_privilege('authenticated','_ops_close_money(date,date,uuid,text)','execute'),'drawer helper private');
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select app_branch_accounts(_cairo_today(),_cairo_today(),null);
select app_workspace_home();
select pg_temp.ok(not has_function_privilege('anon','_ops_collection(uuid)','execute'),'helpers private after all migrations');
rollback;
