-- Run only against an isolated copy of the application schema. Every fixture is synthetic.
-- The outer transaction is rolled back by the test runner.
insert into locations(id,name,is_main) values('test-ops','اختبار',true);
insert into jobs(key,name,all_locs,perms) values('gm','مدير اختبار',true,'{}'),('test-worker','موظف اختبار',false,'{"sell":2,"stock":1}');
insert into profiles(user_id,username,role,job,location_id,locs,full_name) values
 ('11111111-1111-4111-8111-111111111111','ops-manager','manager','gm','test-ops','{test-ops}','مدير اختبار'),
 ('22222222-2222-4222-8222-222222222222','ops-worker','branch','test-worker','test-ops','{test-ops}','بائع اختبار');
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
insert into products(id,code,name,size_label,price) values('33333333-3333-4333-8333-333333333333','TEST-OPS','منتج اختبار','عبوة',100);
insert into stock values('test-ops','33333333-3333-4333-8333-333333333333',100);

create function pg_temp.assert_ok(v boolean,msg text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'TEST FAILED: %',msg;end if;end$$;
-- A partial return, and a return that was previously canceled.
do $$ declare r jsonb; sid uuid; rid uuid; before_qty int; n int; begin
  select qty into before_qty from stock where location_id='test-ops' and product_id='33333333-3333-4333-8333-333333333333';
  r:=app_sell_pay_v7('test-ops','[{"product_id":"33333333-3333-4333-8333-333333333333","qty":3}]',gen_random_uuid(),300,p_channel=>'whatsapp');sid:=(r->>'sale_id')::uuid;
  perform pg_temp.assert_ok(r->>'seller_code' is not null,'stable seller code in sale response');
  perform pg_temp.assert_ok(r->>'channel'='whatsapp','online channel saved');
  rid:=app_return_add(sid,'[{"product_id":"33333333-3333-4333-8333-333333333333","qty":1}]','اختبار',gen_random_uuid());
  perform app_return_cancel(rid);
  rid:=app_return_add(sid,'[{"product_id":"33333333-3333-4333-8333-333333333333","qty":1}]','اختبار',gen_random_uuid());
  perform app_sale_void(sid,'فاتورة اختبار');
  perform pg_temp.assert_ok((select qty=before_qty from stock where location_id='test-ops' and product_id='33333333-3333-4333-8333-333333333333'),'partial return net stock restored');
  perform pg_temp.assert_ok((select count(*)=2 from returns where sale_id=sid),'returns retained');
  perform pg_temp.assert_ok((select voided_at is not null from sales where id=sid),'original invoice retained');
  perform pg_temp.assert_ok((select count(*)=0 from posted_sales where id=sid),'canceled invoice excluded from sales reports');
  select count(*) into n from movements where ref=sid;
  perform app_sale_void(sid,'ضغط مكرر');
  perform pg_temp.assert_ok((select count(*)=n from movements where ref=sid),'repeat cancel is idempotent');
  perform pg_temp.assert_ok(app_bill_get('sale',sid)->>'status'='voided','canceled receipt available');
  begin perform app_return_add(sid,'[{"product_id":"33333333-3333-4333-8333-333333333333","qty":1}]','اختبار',gen_random_uuid());raise exception 'TEST FAILED: return accepted on void';exception when others then if sqlerrm like 'TEST FAILED:%' then raise;end if;end;
end $$;
-- Full return must add no extra stock when canceled.
do $$ declare r jsonb; sid uuid; before_qty int; begin
 select qty into before_qty from stock where location_id='test-ops' and product_id='33333333-3333-4333-8333-333333333333';
 r:=app_sell_pay_v7('test-ops','[{"product_id":"33333333-3333-4333-8333-333333333333","qty":2}]',gen_random_uuid(),200);sid:=(r->>'sale_id')::uuid;
 perform app_return_add(sid,'[{"product_id":"33333333-3333-4333-8333-333333333333","qty":2}]','اختبار',gen_random_uuid());
 perform app_sale_delete(sid);
 perform pg_temp.assert_ok((select qty=before_qty from stock where location_id='test-ops' and product_id='33333333-3333-4333-8333-333333333333'),'full return not restored twice');
end $$;
-- Daily pay uses unique attendance days, handles edits and reversals, adds advances once.
do $$ declare u uuid:='22222222-2222-4222-8222-222222222222';d date:=_cairo_today();p jsonb;req uuid:=gen_random_uuid(); begin
 perform app_pay_set(u,d,jsonb_build_object('pay_mode','daily','daily_rate',200,'base',9999,'track_from',d,'absence_amount',100,'sale_pct',5));
 perform app_attend_set(u,d,d::timestamp at time zone 'Africa/Cairo');
 perform app_attend_set(u,d,now());
 p:=app_pay_month(u,extract(year from d)::int,extract(month from d)::int);
 perform pg_temp.assert_ok((p->>'base')::numeric=200,'daily base counts a day once');
 perform pg_temp.assert_ok((p->>'absence_total')::numeric=0,'daily pay does not double deduct absence');
 perform app_advance_add(u,d,50,'سلفة اختبار',req);perform app_advance_add(u,d,50,'سلفة اختبار',req);
 p:=app_pay_month(u,extract(year from d)::int,extract(month from d)::int);
 perform pg_temp.assert_ok((p->>'net')::numeric=150,'advance deducted once');
 perform app_attend_del(u,d);
 p:=app_pay_month(u,extract(year from d)::int,extract(month from d)::int);
 perform pg_temp.assert_ok((p->>'base')::numeric=0,'attendance deletion recalculates daily pay');
 perform pg_temp.assert_ok((select count(*)=3 from attendance_audit where user_id=u and day=d),'attendance audit retained');
 perform app_pay_set(u,d,'{"pay_mode":"monthly","base":3000,"absence_amount":0}');
 p:=app_pay_month(u,extract(year from d)::int,extract(month from d)::int);
 perform pg_temp.assert_ok((p->>'base')::numeric=3000,'monthly base unaffected by attendance count');
 perform app_pay_bonus_set(array[u],d,7.5);
 perform pg_temp.assert_ok((_pay_eff(u,d)).sale_pct=7.5,'manager can edit sales bonus percentage');
end $$;
-- POS-only products are sellable but absent from public catalogue; mapped supplier is filterable.
do $$ declare pid uuid;sp uuid; begin
 insert into suppliers(name) values('مورد اختبار') returning id into sp;
 pid:=app_product_create('{"code":"TEST-OLD","name":"عسل عبوة قديمة","size_label":"500 جم","price":150}', 'test-ops',4,sp);
 perform pg_temp.assert_ok((select count(*)=0 from site_products where id=pid),'POS product hidden from storefront');
 perform pg_temp.assert_ok((select qty=4 from stock where product_id=pid and location_id='test-ops'),'opening balance recorded');
 perform pg_temp.assert_ok((select count(*)=1 from supplier_items where supplier_id=sp and product_id=pid),'supplier mapping saved');
 perform pg_temp.assert_ok((app_inventory_suppliers()->'suppliers') @> jsonb_build_array(jsonb_build_object('id',sp)),'inventory supplier filter provided');
end $$;
-- A normal seller cannot void, alter payroll or enter another employee's attendance.
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$ begin
 begin perform app_sale_void((select id from sales limit 1),'غير مسموح');raise exception 'TEST FAILED: seller voided';exception when others then if sqlerrm like 'TEST FAILED:%' then raise;end if;end;
 begin perform app_pay_set('22222222-2222-4222-8222-222222222222',_cairo_today(),'{"base":99999}');raise exception 'TEST FAILED: seller changed salary';exception when others then if sqlerrm like 'TEST FAILED:%' then raise;end if;end;
 begin perform app_attend_set('11111111-1111-4111-8111-111111111111',_cairo_today(),now());raise exception 'TEST FAILED: unauthorized attendance';exception when others then if sqlerrm like 'TEST FAILED:%' then raise;end if;end;
end $$;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
-- Loyalty reverses only the remaining earned amount; a discounted partial refund is proportional.
do $$ declare c uuid:=gen_random_uuid();r jsonb;sid uuid;p jsonb;begin
 insert into customers(user_id,name,phone,code) values(c,'عميل اختبار','01012345678','CTEST001');
 r:=app_sell_pay_v7('test-ops','[{"product_id":"33333333-3333-4333-8333-333333333333","qty":3}]',gen_random_uuid(),270,p_discount_pct=>10,p_customer=>c);sid:=(r->>'sale_id')::uuid;
 perform pg_temp.assert_ok((select points_lifetime=270 from customers where user_id=c),'earned points on discounted invoice');
 perform app_return_add(sid,'[{"product_id":"33333333-3333-4333-8333-333333333333","qty":1}]','مرتجع جزئي',gen_random_uuid());
 perform pg_temp.assert_ok((select points_lifetime=180 from customers where user_id=c),'partial return reverses proportional points');
 perform app_sale_void(sid,'إلغاء اختبار');
 perform pg_temp.assert_ok((select points_lifetime=0 from customers where user_id=c),'void clears remaining earned points');
 p:=app_customer_card(c);
 perform pg_temp.assert_ok((p->'purchases') @> jsonb_build_array(jsonb_build_object('id',sid,'status','voided')),'customer history keeps canceled receipt');
 perform pg_temp.assert_ok(app_bill_get('sale',sid)->>'cust_phone'='01012345678','receipt contains customer phone');
 perform pg_temp.assert_ok(app_bill_get('sale',sid)->>'cust_code' is not null,'receipt contains fixed customer code');
end $$;
-- App reports must exclude retained voided rows, not merely hide them in the interface.
select pg_temp.assert_ok((select count(*)=0 from app_day_sales2('test-ops',_cairo_today())),'daily reporting excludes canceled invoices');
select pg_temp.assert_ok((select coalesce(sum(bills),0)=0 from app_staff_report2(extract(year from _cairo_today())::int,extract(month from _cairo_today())::int)),'staff reporting excludes canceled invoices');
-- An invoice retry preserves its original channel, seller and quantities.
do $$ declare req uuid:=gen_random_uuid();a jsonb;b jsonb;sid uuid;before_qty int;begin
 select qty into before_qty from stock where location_id='test-ops' and product_id='33333333-3333-4333-8333-333333333333';
 a:=app_sell_pay_v7('test-ops','[{"product_id":"33333333-3333-4333-8333-333333333333","qty":1}]',req,100,p_channel=>'facebook');
 b:=app_sell_pay_v7('test-ops','[{"product_id":"33333333-3333-4333-8333-333333333333","qty":1}]',req,100,p_channel=>'whatsapp');
 perform pg_temp.assert_ok(a->>'sale_id'=b->>'sale_id' and b->>'channel'='facebook','retry preserves invoice identity and source');
 perform pg_temp.assert_ok((select qty=before_qty-1 from stock where location_id='test-ops' and product_id='33333333-3333-4333-8333-333333333333'),'retry does not deduct stock twice');
 perform app_sale_void((a->>'sale_id')::uuid,'إغلاق اختبار');
end $$;
-- Invalid input rolls back the entire action, including intermediate stock movements.
do $$ declare sid uuid;before_qty int;begin
 select id into sid from sales where voided_at is not null limit 1;
 select qty into before_qty from stock where location_id='test-ops' and product_id='33333333-3333-4333-8333-333333333333';
 begin perform app_sale_void(sid,''); exception when others then null; end;
 perform pg_temp.assert_ok((select qty=before_qty from stock where location_id='test-ops' and product_id='33333333-3333-4333-8333-333333333333'),'bad/repeated cancel does not change stock');
end $$;
-- Bundle components and free gifts are restored along with net posted returns.
do $$ declare b uuid:=gen_random_uuid();p uuid:=gen_random_uuid();r jsonb;sid uuid;a int;begin
 insert into products(id,code,name,price) values(p,'TEST-EXTRA','منتج إضافي',50),(b,'TEST-BUNDLE','عرض اختبار',200);
 insert into stock values('test-ops',p,20);
 insert into bundles(product_id) values(b);
 insert into bundle_items(bundle_id,product_id,qty) values(b,'33333333-3333-4333-8333-333333333333',2),(b,p,1);
 select qty into a from stock where location_id='test-ops' and product_id='33333333-3333-4333-8333-333333333333';
 r:=app_sell_pay_v7('test-ops',jsonb_build_array(jsonb_build_object('product_id',b,'qty',2)),gen_random_uuid(),400,p_gifts=>jsonb_build_array(jsonb_build_object('product_id',p,'qty',1)));
 sid:=(r->>'sale_id')::uuid;
 perform app_return_add(sid,jsonb_build_array(jsonb_build_object('product_id',b,'qty',1)),'مرتجع عرض',gen_random_uuid());
 perform app_sale_void(sid,'إلغاء عرض');
 perform pg_temp.assert_ok((select qty=a from stock where location_id='test-ops' and product_id='33333333-3333-4333-8333-333333333333'),'bundle first component restored');
 perform pg_temp.assert_ok((select qty=20 from stock where location_id='test-ops' and product_id=p),'bundle second component plus gift restored');
end $$;
-- A seller's percentage uses net discounted sales less returns, then becomes zero on void.
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$ declare r jsonb;sid uuid;d date:=_cairo_today();p jsonb;begin
 r:=app_sell_pay_v7('test-ops','[{"product_id":"33333333-3333-4333-8333-333333333333","qty":2}]',gen_random_uuid(),180,p_discount_pct=>10);sid:=(r->>'sale_id')::uuid;
 perform set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
 perform app_return_add(sid,'[{"product_id":"33333333-3333-4333-8333-333333333333","qty":1}]','جزئي',gen_random_uuid());
 p:=app_pay_month('22222222-2222-4222-8222-222222222222',extract(year from d)::int,extract(month from d)::int);
 perform pg_temp.assert_ok((p->>'commission')::numeric=6.75,'sales bonus computed on net of discount and return');
 perform app_sale_void(sid,'إلغاء اختبار نسبة');
 p:=app_pay_month('22222222-2222-4222-8222-222222222222',extract(year from d)::int,extract(month from d)::int);
 perform pg_temp.assert_ok((p->>'commission')::numeric=0,'canceled sales excluded from sales bonus');
end $$;
-- Referral reversals are append-only and do not deduct twice if already reversed.
do $$ declare owner uuid:=gen_random_uuid();r jsonb;sid uuid;begin
 insert into customers(user_id,name,phone,code,commission_balance) values(owner,'شريك اختبار','01112345678','CREF0001',100);
 insert into app_settings(key,value) values('code_owner_commission','0.10'),('code_buyer_discount','0') on conflict(key) do update set value=excluded.value;
 r:=app_sell_pay_v7('test-ops','[{"product_id":"33333333-3333-4333-8333-333333333333","qty":1}]',gen_random_uuid(),100,p_code=>'CREF0001');sid:=(r->>'sale_id')::uuid;
 perform pg_temp.assert_ok((select commission_balance=110 from customers where user_id=owner),'referral commission earned');
 perform app_commission_reverse_sale(sid);
 perform app_sale_void(sid,'سبق عكس العمولة');
 perform pg_temp.assert_ok((select commission_balance=100 from customers where user_id=owner),'referral commission not reversed twice');
 perform pg_temp.assert_ok((select count(*)=2 from commission_entries where sale_id=sid),'earned and reversed referral entries preserved');
end $$;
-- A hidden, previously public SKU remains only as an unavailable tombstone for old static cards.
do $$ declare p uuid;begin
 p:=app_product_create('{"code":"TEST-TOMBSTONE","name":"عبوة قديمة مخفية","price":100}');
 update products set site_sku='test-old-public-sku' where id=p;
 perform pg_temp.assert_ok((select active=false and in_stock=false and name is null and price is null and code is null from site_products where id=p),'hidden public SKU reveals no private POS details');
end $$;
