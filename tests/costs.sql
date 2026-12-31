begin;
create function pg_temp.ok(v boolean,msg text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'TEST FAILED: %',msg;end if;end$$;
create function pg_temp.no(q text,msg text) returns void language plpgsql as $$begin begin execute q;exception when others then return;end;raise exception 'TEST FAILED: %',msg;end$$;
insert into locations(id,name) values('br','فرع تجربة');
insert into jobs(key,name,all_locs,perms) values('gm','مدير',true,'{}'),('staff','بائع',false,'{"sell":2,"rep":1}');
insert into profiles(user_id,username,role,job,location_id,locs,full_name) values('11111111-1111-4111-8111-111111111111','manager','manager','gm','main','{main}','مدير'),('22222222-2222-4222-8222-222222222222','staff','branch','staff','br','{br}','بائع');
insert into products(id,code,name,size_label,price) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','001','منتج','500 جم',100),('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','002','هدية','عبوة',50),('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3','003','ناقص','عبوة',70);
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
create temporary table ct(k text primary key,id uuid);
select pg_temp.ok(_cost_total('[{"name":"خامة","qty":500,"qty_unit":"g","purchase_qty":1,"purchase_unit":"kg","price":100},{"name":"عبوة","qty":1,"price":5}]')=55,'unit conversion');
select pg_temp.ok(_cost_total('[{"name":"ناقص","qty":1,"price":null}]') is null,'missing is not zero');
select pg_temp.ok(_cost_total('[{"name":"مجاني","qty":1,"price":0}]')=0,'actual zero accepted');
select pg_temp.no($q$select _cost_total('[{"name":"خطأ","qty":1,"qty_unit":"g","purchase_unit":"ml","price":5}]')$q$,'incompatible dimensions');
select app_cost_material_save('{"name":"استيكر","unit":"unit","purchase_qty":100,"price":50}');
select app_cost_save('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','{"mode":"recipe","lines":[{"name":"منتج","qty":1,"price":40}]}',gen_random_uuid());
select app_cost_receive('main',null,'[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":10,"unit_cost":40},{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2","qty":10,"unit_cost":10}]','فاتورة تجريبية',gen_random_uuid());
select app_cost_receive('main',null,'[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":10,"unit_cost":60}]','فاتورة ثانية',gen_random_uuid());
select pg_temp.ok((select value=1000 and qty=20 and known_qty=20 from cost_stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'weighted receipt');
do $$declare x jsonb;s uuid;r uuid;q numeric;begin
 x:=app_sell_pay_v8('main','[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":3}]',gen_random_uuid(),300,p_gifts=>'[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2","qty":1}]');s:=(x->>'sale_id')::uuid;insert into ct values('sale',s);
 perform pg_temp.ok((select cost=150 and complete and not estimated from _profit_sale_lines(s)),'snapshot true moving average');
 perform pg_temp.ok((select cost=10 and complete from _profit_gifts(s)),'gift actual cost');
 perform app_cost_save('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','{"lines":[{"name":"جديد","price":90}]}',gen_random_uuid());
 perform pg_temp.ok((select cost=150 from _profit_sale_lines(s)),'new card never recosts history');
 r:=app_return_add(s,'[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":1}]','مرتجع',gen_random_uuid());
 perform pg_temp.ok((select value=900 and qty=18 from cost_stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'return original cost');
 perform pg_temp.ok((app_profit_period(_cairo_today(),_cairo_today(),'main')->'totals'->>'cogs')::numeric=100,'net returned COGS');
 perform app_sale_void(s,'إلغاء مع المرتجع');perform app_sale_void(s,'إعادة الإلغاء');
 perform pg_temp.ok((select value=1000 and qty=20 from cost_stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'void net return preserves value');
 perform pg_temp.ok((select value=100 and qty=10 from cost_stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'),'void gifts restored');
end$$;
do $$declare t uuid;i uuid;r uuid:=gen_random_uuid();begin
 t:=app_transfer_plan('main','br',auth.uid(),'[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":4}]','تجربة',r);
 perform pg_temp.ok((select qty=20 from cost_stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'plan no value deduction');
 perform app_fulfillment_dispatch(t,null,gen_random_uuid());
 perform pg_temp.ok((select value=200 and qty=4 from cost_stock where location_id='br' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'transfer cost carried');
 select id into i from fulfillment_items where task_id=t;
 perform app_transfer_correct(t,i,2,'تصحيح العدد',gen_random_uuid());
 perform pg_temp.ok((select sum(value)=1000 and sum(qty)=20 from cost_stock where product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'transfer correction preserves value');
 perform pg_temp.ok((select qty=2 and value=100 from cost_stock where location_id='br' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'correction destination actual value');
end$$;
-- Monthly rent proration, settlement replacement and no duplicated existing expenses.
select app_branch_contract('{"location_id":"br","starts":"2026-12-01","mode":"both","rent":3100,"rent_period":"month","commission_pct":10,"commission_basis":"net_merch"}','عقد صحيح');
select pg_temp.ok((select sum(amount)=1000 from _branch_cost_rows('2026-12-01','2026-12-10','br') where category='rent'),'calendar month rent allocation');
insert into ct select 'charge',app_branch_charge('{"location_id":"br","category":"rent","mode":"settlement","amount":900,"period_from":"2026-12-01","period_to":"2026-12-10","note":"تسوية إيجار"}',gen_random_uuid());
select pg_temp.ok((select sum(amount)=900 from _branch_cost_rows('2026-12-01','2026-12-10','br') where category='rent'),'settlement replaces expected rent');
select app_branch_charge_cancel((select id from ct where k='charge'),'إلغاء تسوية');
select pg_temp.ok((select sum(amount)=1000 from _branch_cost_rows('2026-12-01','2026-12-10','br') where category='rent'),'cancel restores contract');
insert into expenses(kind,id,location_id,amount,expense_date,details,recorded_by) values('expense','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','br',200,'2026-12-01','نقل قديم','مدير');
select app_branch_charge('{"location_id":"br","category":"transport","amount":200,"period_from":"2026-12-01","period_to":"2026-12-01","expense_id":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1","note":"ربط نقل قديم"}',gen_random_uuid());
select pg_temp.ok((select sum(amount)=300 from _branch_cost_rows('2026-12-01','2026-12-01','br')),'existing expense linked once');
select app_branch_trip('2026-12-02',100,'[{"location_id":"main","amount":40},{"location_id":"br","amount":60}]','رحلة موزعة',gen_random_uuid());
select pg_temp.no($q$select app_branch_trip('2026-12-02',100,'[{"location_id":"br","amount":90}]','توزيع خطأ',gen_random_uuid())$q$,'allocation must balance');
select app_branch_accounts('2026-12-01','2026-12-31',null);
select app_finance_period('2026-12-01','2026-12-31',null);

-- Shared expense source is replaced exactly once; cancel restores its original posting.
insert into expenses(kind,id,location_id,amount,expense_date,details,recorded_by) values('expense','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2','main',300,'2026-12-03','مشترك','مدير');
do $$declare a uuid;n numeric;r uuid:=gen_random_uuid();begin
 a:=app_branch_allocation('2026-12-03','2026-12-03','utilities',300,'[{"location_id":"main","amount":100},{"location_id":"br","amount":200}]','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2','توزيع المرافق',r);
 perform pg_temp.ok(app_branch_allocation('2026-12-03','2026-12-03','utilities',300,'[]',null,'إعادة',r)=a,'allocation retry');
 perform pg_temp.ok((select sum(amount)=400 from _branch_cost_rows('2026-12-03','2026-12-03',null)),'shared expense original excluded once');
 perform pg_temp.no(format('select app_branch_charge_cancel(%L,%L)',(select id from branch_charges where trip_id=a limit 1),'إلغاء نصيب منفرد'),'cannot orphan one allocation share');
 perform app_branch_allocation_cancel(a,'إلغاء التوزيع');
 perform pg_temp.ok((select sum(amount)=400 from _branch_cost_rows('2026-12-03','2026-12-03',null)),'shared expense original restored on cancel');
end$$;
-- Bundle cost follows physical component snapshots and allocates shared components correctly.
insert into products(id,code,name,size_label,price) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4','004','عرض عبوتين','عرض',170);
insert into bundles(product_id) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4');
insert into bundle_items(bundle_id,product_id,qty) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',2);
do $$declare s uuid;x jsonb;begin
 x:=app_sell_pay_v8('main','[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4","qty":1},{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":1}]',gen_random_uuid(),270);s:=(x->>'sale_id')::uuid;
 perform pg_temp.ok((select sum(cost)=150 and bool_and(complete) from _profit_sale_lines(s)),'bundle and plain shared component allocation');
 perform app_sale_void(s,'إلغاء اختبار العرض');
end$$;
-- Import is atomic and retry-safe, never partially updating a valid row before a bad code.
select pg_temp.no($q$select app_cost_bulk('[{"code":"001","lines":[{"name":"صحيح","price":1}]},{"code":"BAD-CODE","lines":[{"name":"خطأ","price":1}]}]',gen_random_uuid())$q$,'atomic invalid import');
select pg_temp.ok(not exists(select 1 from cost_versions where total=1),'invalid batch rolled back');
-- Online stock value waits for confirmation, including partial cancellation.
insert into customers(user_id,name,phone,code) values('55555555-5555-4555-8555-555555555555','عميل اختبار','01012345678','CTEST01');
insert into app_settings(key,value) values('site_shipping_zones','{"القاهرة":{"fee":74,"areas":[]}}');
do $$declare o uuid;t uuid;i uuid;n numeric;s uuid;begin
 o:=app_online_order_create('{"channel":"whatsapp","name":"عميل اختبار","phone":"01012345678","governorate":"القاهرة","address":"عنوان اختبار بالتفصيل","shipping":74,"discount":0,"location":"main"}','[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":2}]','[]',auth.uid(),gen_random_uuid());
 select value into n from cost_stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
 select id into t from fulfillment_tasks where order_id=o;select id into i from fulfillment_items where task_id=t;
 perform app_fulfillment_dispatch(t,jsonb_build_array(jsonb_build_object('item_id',i,'qty',1)),gen_random_uuid());
 perform pg_temp.ok((select sale_id is null from orders where id=o),'partial online not recognized yet');
 perform app_online_cancel(o,'إلغاء تجهيز جزئي',true,gen_random_uuid());
 perform pg_temp.ok((select value=n from cost_stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'partial online cancellation preserves original cost');
end$$;
-- Promotions keep their original snapshot and highest discount, with server total guard.
insert into ct select 'campaign',app_branch_campaign(jsonb_build_object('location_id','main','name','عرض تجربة','starts_at',now()-interval '1 hour','ends_at',now()+interval '1 hour','discount_kind','percent','discount_value',10,'min_qty',2,'channels',jsonb_build_array('branch','whatsapp')),'عرض تجريبي');
select pg_temp.ok(jsonb_array_length(app_branch_offer_quote('main','[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":1}]','branch')->'offers')=0,'minimum quantity');
do $$declare x jsonb;s uuid;begin
 x:=app_sell_pay_v8('main','[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":2}]',gen_random_uuid(),180);s:=(x->>'sale_id')::uuid;insert into ct values('promo-sale',s);
 perform pg_temp.ok((select total=180 and disc_source='campaign_amount' from sales where id=s),'campaign amount applied');
 perform pg_temp.ok((select count(*)=1 from sale_campaigns where sale_id=s),'offer snapshot stored');
 perform pg_temp.no(format('select app_sale_item_set_disc(%L,%L,%L,1,100)',s,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'campaign edits must reissue');
 perform pg_temp.no($q$select app_sell_pay_v8('main','[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":2}]',gen_random_uuid(),200)$q$,'stale checkout total atomic rejection');
 perform pg_temp.no(format('select app_cost_sale_override(%L,%L,1,%L,%L)',s,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','تغيير تكلفة معلومة',gen_random_uuid()),'cannot replace actual immutable COGS');
end$$;
select app_branch_campaign_report(_cairo_today(),_cairo_today(),'main');
-- Gift offer snapshots remain attached when an online order ships after the offer is disabled.
do $$declare c uuid;o uuid;t uuid;s uuid;v numeric;begin
 c:=app_branch_campaign(jsonb_build_object('location_id','main','name','هدية أونلاين','starts_at',now()-interval '1 hour','ends_at',now()+interval '1 hour','discount_kind','gift','min_qty',2,'gift_product_id','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','gift_qty',1,'channels',jsonb_build_array('whatsapp')),'عرض هدية');
 o:=app_online_order_create(jsonb_build_object('channel','whatsapp','name','عميل اختبار','phone','01012345678','governorate','القاهرة','address','عنوان اختبار بالتفصيل','shipping',74,'discount',0,'location','main','campaign_id',c,'expected_total',274),'[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":2}]','[]',auth.uid(),gen_random_uuid());
 perform pg_temp.ok((select sale_id is null from orders where id=o),'online campaign no premature revenue');
 select id into t from fulfillment_tasks where order_id=o;
 update branch_campaigns set active=false where id=c;
 perform app_fulfillment_dispatch(t,null,gen_random_uuid());
 select sale_id into s from orders where id=o;
 perform pg_temp.ok(s is not null and (select campaign_id=c and gift_qty=1 from sale_campaigns where sale_id=s),'dispatch preserves order gift campaign snapshot');
 perform pg_temp.ok((select sum(cost)=100 and bool_and(complete) from _profit_sale_lines(s)),'online cost frozen at dispatch');
 perform pg_temp.ok((select sum(cost)=10 and bool_and(complete) from _profit_gifts(s)),'online gift cost recorded');
 perform app_return_add(s,'[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":1}]','مرتجع عرض',gen_random_uuid());
 perform pg_temp.ok(jsonb_array_length((select z->'returns' from jsonb_array_elements(app_branch_campaign_report(_cairo_today(),_cairo_today(),'main')) z where z->>'id'=c::text))=1,'offer refunds reported by date');
end$$;
-- Unpriced existing stock stays explicitly unknown. Approval affects only future sales.
select _move('main','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',5,'receive',gen_random_uuid(),'ناقص',false,'مدير');
do $$declare s uuid;x jsonb;begin
 x:=app_sell_pay_v8('main','[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3","qty":1}]',gen_random_uuid(),70);s:=(x->>'sale_id')::uuid;
 perform pg_temp.ok(not (select complete from _profit_sale_lines(s)),'unknown cost flagged');
 perform pg_temp.ok(not (app_profit_period(_cairo_today(),_cairo_today(),'main')->'totals'->>'complete')::boolean,'unknown prevents final profit');
 perform app_cost_opening('main','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',20,false,'اعتماد رصيد',gen_random_uuid());
 perform pg_temp.ok(not (select complete from _profit_sale_lines(s)),'opening approval does not invent history');
 perform app_cost_sale_override(s,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',18,'مستند تاريخي',gen_random_uuid());
 perform pg_temp.ok((select complete and estimated and cost=18 from _profit_sale_lines(s)),'historical explicit approval labeled');
end$$;
select pg_temp.ok(not has_function_privilege('anon','_cost_factor(text)','execute'),'private cost helpers');
select pg_temp.ok(not has_table_privilege('authenticated','cost_versions','select'),'cost table not public');
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select pg_temp.no('select app_cost_catalog()','cost scope private');
select pg_temp.no($q$select app_branch_accounts('2026-12-01','2026-12-31',null)$q$,'branch accounts private');
select pg_temp.no($q$select app_profit_period('2026-12-01','2026-12-31',null)$q$,'profit private');
rollback;
