begin;
create function pg_temp.assert_ok(v boolean,msg text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'TEST FAILED: %',msg;end if;end$$;
create function pg_temp.reject(q text,msg text) returns void language plpgsql as $$begin begin execute q;exception when others then return;end;raise exception 'TEST FAILED: %',msg;end$$;
select pg_temp.assert_ok((select perms->>'dispatch_plan'='2' from jobs where key='legacy'),'legacy issue permission retained');
select pg_temp.assert_ok((select perms->>'dispatch_plan'='0' from jobs where key='explicit-off'),'explicit revocation remains effective');
insert into jobs(key,name,all_locs,perms) values('gm','مدير',true,'{}'),('report-main','تقارير فرع',false,'{"rep":1}');
insert into locations(id,name) values('outside','فرع آخر');
insert into profiles(user_id,username,role,job,location_id,locs,full_name) values
 ('11111111-1111-4111-8111-111111111111','fin-manager','manager','gm','main','{main}','مدير التقارير'),
 ('33333333-3333-4333-8333-333333333333','fin-reporter','main','report-main','main','{main}','قارئ تقارير');
insert into products(id,code,name,price,active) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','FIN-A','صنف أ',100,true),('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','FIN-B','صنف ب',50,false),('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3','FIN-IDLE','صنف بلا مبيعات',40,true);
insert into stock values('main','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',8);
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
insert into sales(id,location_id,user_id,employee,total,subtotal,discount_amount,created_at,pay_method) values
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','main',auth.uid(),'مدير التقارير',270,300,30,'2026-10-15 00:00:00+03','cash'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2','main',auth.uid(),'مدير التقارير',174,100,0,'2026-10-15 23:59:59.999+03','instapay'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3','main',auth.uid(),'مدير التقارير',100,100,0,'2026-10-14 23:59:59.999+03','cash'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4','main',auth.uid(),'مدير التقارير',100,100,0,'2026-10-16 00:00:00+03','cash'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5','outside',auth.uid(),'مدير التقارير',100,100,0,'2026-10-15 13:00+03','cash'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb6','main',auth.uid(),'مدير التقارير',999,999,0,'2026-10-14 12:00+03','cash');
update sales set voided_at='2026-10-15 15:00+03',voided_by=auth.uid(),void_reason='اختبار إلغاء' where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb6';
insert into orders(name,phone,governorate,address,status,channel,sale_id,shipping,subtotal,total,placed_at) values('عميل','01012345678','القاهرة','عنوان اختبار','out_for_delivery','whatsapp','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',74,100,174,'2026-10-10 12:00+03');
insert into sale_items values('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',2,100),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',2,50),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',1,100),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',1,100),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',1,100),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',1,100);
insert into returns(id,sale_id,location_id,total,status,created_at,employee) values
 ('cccccccc-cccc-4ccc-8ccc-ccccccccccc1','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','main',90,'posted','2026-10-15 12:00+03','مدير التقارير'),
 ('cccccccc-cccc-4ccc-8ccc-ccccccccccc2','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3','main',100,'posted','2026-10-15 12:10+03','مدير التقارير'),
 ('cccccccc-cccc-4ccc-8ccc-ccccccccccc3','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','main',50,'canceled','2026-10-15 12:20+03','مدير التقارير');
insert into return_items values('cccccccc-cccc-4ccc-8ccc-ccccccccccc1','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',1,100),('cccccccc-cccc-4ccc-8ccc-ccccccccccc2','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',1,100);
insert into expenses(kind,location_id,amount,details,expense_date,recorded_by) values('expense','main',20,'مصروف يوم الاختبار','2026-10-15','مدير التقارير'),('expense','outside',99,'خارج الفرع','2026-10-15','مدير التقارير');
insert into withdrawals(kind,location_id,total,note,wdate,created_at) values('personal','main',70,'مسحوبات منتجات','2026-10-15','2026-10-15 15:00+03');
do $$declare d jsonb;t jsonb;n numeric;begin
 d:=app_finance_period('2026-10-15','2026-10-15','main');t:=d->'totals';
 perform pg_temp.assert_ok((t->>'invoices')::int=2,'Cairo midnight boundaries include whole chosen day');
 perform pg_temp.assert_ok((t->>'sales')::numeric=444,'invoice total agrees with details');
 perform pg_temp.assert_ok((t->>'returns')::numeric=190,'returns dated in period include prior-period sale');
 perform pg_temp.assert_ok((t->>'net_sales')::numeric=254,'net after returns');
 perform pg_temp.assert_ok((t->>'expenses')::numeric=20 and (t->>'sales_less_expenses')::numeric=234,'expense separated from product withdrawals');
 perform pg_temp.assert_ok((t->>'product_withdrawals')::numeric=70,'withdrawals shown separately');
 perform pg_temp.assert_ok((t->>'merchandise_net')::numeric=180,'merchandise revenue excludes shipping');
 perform pg_temp.assert_ok((t->>'void_count')::int=1 and jsonb_array_length(d->'voids')=1,'void audit kept outside posted sales');
 select sum((v->>'net_revenue')::numeric) into n from jsonb_array_elements(d->'products') v;
 perform pg_temp.assert_ok(n=(t->>'merchandise_net')::numeric,'all product net revenues reconcile to merchandise total');
 perform pg_temp.assert_ok(exists(select 1 from jsonb_array_elements(d->'products') v where v->>'code'='FIN-B'),'inactive previously sold product retained');
 perform pg_temp.assert_ok(exists(select 1 from jsonb_array_elements(d->'idle_products') v where v->>'code'='FIN-IDLE'),'idle stock product identified');
 perform pg_temp.assert_ok((select count(*)=1 from jsonb_array_elements(d->'sales') v where v->>'source'='whatsapp'),'online linked order source normalized');
 perform pg_temp.assert_ok((d->'previous'->>'sales')::numeric=100,'equal previous period excludes voided sales');
 d:=app_finance_period('2026-10-01','2026-10-31','main');perform pg_temp.assert_ok(jsonb_array_length(d->'days')=31,'complete calendar month including zero days');
 d:=app_finance_period('2025-01-01','2025-01-01','main');perform pg_temp.assert_ok((d->'totals'->>'invoices')::int=0,'empty day valid');
end$$;
-- Fractional discounts must reconcile exactly to cents, rather than multiplying counts by current catalogue prices.
insert into sales(id,location_id,total,subtotal,discount_amount,created_at) values('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb7','main',0.01,2,1.99,'2026-10-17 10:00+03');
insert into sale_items values('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb7','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',1,1),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb7','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',1,1);
select pg_temp.assert_ok((select sum(net)=0.01 from _finance_lines('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb7')),'allocation has exact residual cent');
-- No hidden 1,000-row ceiling: totals and details cover the same full period.
insert into sales(id,location_id,total,created_at) select gen_random_uuid(),'main',5,'2026-10-18 10:00+03' from generate_series(1,1205);
do $$declare d jsonb;begin d:=app_finance_period('2026-10-18','2026-10-18','main');perform pg_temp.assert_ok(jsonb_array_length(d->'sales')=1205 and (d->'totals'->>'sales')::numeric=6025,'all invoices beyond default API page size');end$$;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
do $$declare d jsonb;begin d:=app_finance_period('2026-10-15','2026-10-15');perform pg_temp.assert_ok((d->'totals'->>'sales')::numeric=444,'location-scoped report');end$$;
select pg_temp.reject($q$select app_finance_period('2026-10-15','2026-10-15','outside')$q$,'explicit outside location denied');
select set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777777',true);
select pg_temp.reject($q$select app_finance_period('2026-10-15','2026-10-15')$q$,'warehouse operator cannot read finance');
select pg_temp.assert_ok(not has_function_privilege('anon','app_finance_period(date,date,text)','execute'),'anonymous report access denied');
select pg_temp.assert_ok(not has_function_privilege('authenticated','_finance_lines(uuid,numeric)','execute'),'allocation helper private');
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
insert into customers(user_id,name,phone,code,address,governorate) values('55555555-5555-4555-8555-555555555555','عميل مسجل','01012345678','CFINTEST','عنوان معتمد بالتفصيل','القاهرة');
select pg_temp.assert_ok(app_order_customer_find('CFINTEST')->>'phone'='01012345678','online intake looks up exact customer code');
select pg_temp.assert_ok(app_order_customer_find('01012345678')->>'address'='عنوان معتمد بالتفصيل','online customer address lookup');
select pg_temp.assert_ok((app_order_customer_find('01112345678')->>'found')::boolean=false,'unknown customer is new');
do $$declare n int;q int;o uuid;begin
 select count(*) into n from orders;select coalesce(sum(qty),0) into q from stock;
 perform pg_temp.reject($q$select app_online_order_create('{"channel":"whatsapp","name":"عميل مسجل","phone":"01012345678","governorate":"القاهرة","address":"عنوان معتمد بالتفصيل","discount":10,"shipping":0,"expected_total":1}',
 '[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":2}]','[]','11111111-1111-4111-8111-111111111111',gen_random_uuid())$q$,'stale displayed total accepted');
 perform pg_temp.assert_ok((select count(*)=n from orders),'failed price validation is atomic');
 o:=app_online_order_create('{"channel":"facebook","name":"عميل مسجل","phone":"01012345678","governorate":"القاهرة","address":"عنوان معتمد بالتفصيل","discount":10,"shipping":0,"expected_total":190}',
 '[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":2}]','[]','11111111-1111-4111-8111-111111111111',gen_random_uuid());
 perform pg_temp.assert_ok((select total=190 and sale_id is null from orders where id=o),'catalogue checkout creates queued order only');
 perform pg_temp.assert_ok((select coalesce(sum(qty),0)=q from stock),'catalogue checkout never deducts stock');
end$$;
select set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777777',true);
select pg_temp.reject($q$select app_order_customer_find('CFINTEST')$q$,'customer lookup without online order permissions');
rollback;
