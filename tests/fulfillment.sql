begin;
create function pg_temp.assert_ok(v boolean,msg text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'TEST FAILED: %',msg;end if;end$$;
create function pg_temp.reject(q text,msg text) returns void language plpgsql as $$begin begin execute q;exception when others then return;end;raise exception 'TEST FAILED: %',msg;end$$;
insert into locations(id,name) values('branch-test','فرع اختبار'),('other-test','مكان غير مسموح');
insert into jobs(key,name,all_locs,perms) values('gm','مدير',true,'{}'),('picker','موظف تجهيز',false,'{}'),('coordinator','منسق',false,'{"dispatch_plan":2,"ord":2,"online_rep":1}');
insert into profiles(user_id,username,role,job,location_id,locs,full_name) values
 ('11111111-1111-4111-8111-111111111111','wf-manager','manager','gm','main','{main}','مدير اختبار'),
 ('22222222-2222-4222-8222-222222222222','wf-picker','branch','picker','branch-test','{branch-test}','المكلف بالصرف'),
 ('33333333-3333-4333-8333-333333333333','wf-coordinator','main','coordinator','main','{main}','مستلم الطلب'),
 ('44444444-4444-4444-8444-444444444444','wf-other','branch','picker','branch-test','{branch-test}','موظف آخر');
insert into products(id,code,name,size_label,price,site_visible) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','WF-OLD','عسل قديم','500 جم',100,false),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','WF-NEW','زيت اختبار','250 مل',200,true),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3','WF-GIFT','هدية اختبار','عبوة',50,true);
insert into stock values('main','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',100),('main','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',100),('main','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',100);
insert into customers(user_id,name,phone,code) values('55555555-5555-4555-8555-555555555555','عميل اختبار','01012345678','CWFTEST');
insert into app_settings(key,value) values('site_shipping_zones','{"القاهرة":{"fee":74,"areas":[]}}');
create temporary table wf_test(name text primary key,id uuid);
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
-- Plans never alter stock or sales. Retry returns the same immutable task.
do $$declare t uuid;r uuid:=gen_random_uuid();begin
 t:=app_transfer_plan('main','branch-test','22222222-2222-4222-8222-222222222222','[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":3},{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2","qty":2}]','اختبار',r);
 insert into wf_test values('transfer',t);
 perform pg_temp.assert_ok(app_transfer_plan('main','branch-test','22222222-2222-4222-8222-222222222222','[]','إعادة',r)=t,'plan retry identity');
 perform pg_temp.assert_ok((select count(*)=0 from movements),'plan does not move stock');
 perform pg_temp.assert_ok((select count(*)=0 from sales),'plan does not book revenue');
 perform pg_temp.assert_ok((select count(*)=1 from notifications where ref=t and target_user='22222222-2222-4222-8222-222222222222'),'assigned notification');
end$$;
-- Any active assigned employee can perform only the assigned task, without global warehouse permission.
select set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
select pg_temp.assert_ok(jsonb_array_length(app_fulfillment_list(false))=0,'other employee has no task data');
select pg_temp.reject(format('select app_fulfillment_dispatch(%L,null,%L)',(select id from wf_test where name='transfer'),gen_random_uuid()),'unassigned employee executed');
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$declare t uuid:=(select id from wf_test where name='transfer');i uuid;r uuid:=gen_random_uuid();n int;begin
 perform pg_temp.assert_ok(my_perm('dispatch_plan')=0,'picker has no coordinator permissions');
 perform pg_temp.assert_ok(jsonb_array_length(app_fulfillment_list())=1,'own assignment visible outside global location scope');
 perform pg_temp.assert_ok((select count(*)=1 from app_notifs()),'targeted notice without notif permission');
 insert into notifications(kind,title,topic,location_id) values('sale','سري','sale','branch-test');
 perform pg_temp.assert_ok((select count(*)=1 from app_notifs()),'global notice remains private without permission');
 select id into i from fulfillment_items where task_id=t and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
 perform app_fulfillment_dispatch(t,jsonb_build_array(jsonb_build_object('item_id',i,'qty',1)),r);
 perform pg_temp.assert_ok((select qty=99 from stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'partial source deducted');
 perform pg_temp.assert_ok((select qty=1 from stock where location_id='branch-test' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'destination receives immediately');
 select count(*) into n from movements;perform app_fulfillment_dispatch(t,null,r);
 perform pg_temp.assert_ok((select count(*)=n from movements),'repeated confirmation never duplicates stock');
 perform app_fulfillment_dispatch(t,null,gen_random_uuid());
 perform pg_temp.assert_ok((select state='dispatched' and dispatched_by=auth.uid() and dispatched_at is not null from fulfillment_tasks where id=t),'actor and time persisted');
 perform pg_temp.assert_ok((select qty=97 from stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'all remaining source deducted');
 perform pg_temp.assert_ok((select qty=3 from stock where location_id='branch-test' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'all destination added');
 perform pg_temp.reject(format('select app_fulfillment_dispatch(%L,null,%L)',t,gen_random_uuid()),'completed task can execute twice');
 perform pg_temp.reject(format('select app_transfer_correct(%L,%L,1,%L,%L)',t,i,'تعديل',gen_random_uuid()),'picker corrected transfer');
 perform app_notif_seen(null);
 perform pg_temp.assert_ok((select count(*)=0 from app_notifs() where not read),'own notices can be marked read');
end$$;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$declare t uuid:=(select id from wf_test where name='transfer');i uuid;r uuid:=gen_random_uuid();n int;begin
 select id into i from fulfillment_items where task_id=t and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
 perform app_transfer_correct(t,i,2,'تصحيح العدد',r);select count(*) into n from movements;
 perform app_transfer_correct(t,i,2,'إعادة التصحيح',r);
 perform pg_temp.assert_ok((select count(*)=n from movements),'correction retry idempotent');
 perform pg_temp.assert_ok((select qty=98 from stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'correction source diff');
 perform pg_temp.assert_ok((select qty=2 from stock where location_id='branch-test' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'correction destination diff');
 perform pg_temp.assert_ok((select requested_qty=3 and dispatched_qty=2 from fulfillment_items where id=i),'original plan retained after correction');
 update stock set qty=0 where location_id='branch-test' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
 perform pg_temp.reject(format('select app_transfer_correct(%L,%L,0,%L,%L)',t,i,'بضاعة غير موجودة',gen_random_uuid()),'correction fabricated destination stock');
 perform pg_temp.assert_ok((select qty=98 from stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'failed correction is atomic');
end$$;
-- Order intake staff may sell old POS-only products; planning includes prices, gifts and discount but no stock.
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
do $$declare o uuid;r uuid:=gen_random_uuid();p jsonb;n int;begin
 p:='{"channel":"whatsapp","name":"عميل اختبار","phone":"01012345678","phone_alt":"01112345678","governorate":"القاهرة","address":"شارع الاختبار عمارة 10","shipping":74,"discount":10}';
 select count(*) into n from movements;
 o:=app_online_order_create(p,'[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":2}]','[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3","qty":1}]','22222222-2222-4222-8222-222222222222',r);
 insert into wf_test values('order',o);
 perform pg_temp.assert_ok(app_online_order_create(p,'[]','[]','22222222-2222-4222-8222-222222222222',r)=o,'manual order retry');
 perform pg_temp.assert_ok((select total=264 and subtotal=200 and discount=10 and phone_alt='01112345678' from orders where id=o),'header amounts and extra phone');
 perform pg_temp.assert_ok((select count(*)=n from movements),'manual intake does not move stock');
 perform pg_temp.assert_ok((select count(*)=0 from sales),'manual intake does not realize sale');
 perform pg_temp.assert_ok((app_online_report(_cairo_today(),_cairo_today(),'whatsapp')->'totals'->>'sales_total')::numeric=0,'pending online not revenue');
end$$;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$declare t uuid:=(select id from fulfillment_tasks where order_id=(select id from wf_test where name='order'));s uuid;r uuid:=gen_random_uuid();n int;begin
 perform app_fulfillment_dispatch(t,null,r);
 select sale_id into s from orders where id=(select id from wf_test where name='order');
 perform pg_temp.assert_ok(s is not null,'dispatch recognizes invoice');
 perform pg_temp.assert_ok((select total=264 and channel='whatsapp' and user_id='33333333-3333-4333-8333-333333333333' from sales where id=s),'revenue belongs to intake employee and correct source');
 perform pg_temp.assert_ok((select qty=96 from stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'online stock once');
 perform pg_temp.assert_ok((select qty=99 from stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3'),'gift deducted');
 select count(*) into n from movements;perform app_fulfillment_dispatch(t,null,r);
 perform pg_temp.assert_ok((select count(*)=n from movements),'online dispatch retry no duplicate');
 perform pg_temp.reject(format('select app_fulfillment_tracking(%L,%L,%L,%L)',t,'javascript:alert(1)','TEST','شركة'),'unsafe tracking URL');
 perform app_fulfillment_tracking(t,'https://shipping.example.test/T1','T1','شركة اختبار');
 perform pg_temp.assert_ok((select tracking_code='T1' from orders where sale_id=s),'tracking mirrored on order');
end$$;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
do $$declare o uuid:=(select id from wf_test where name='order');n int;sid uuid;begin
 select count(*) into n from movements;sid:=pos_order_deliver(o);perform pos_order_deliver(o);
 perform pg_temp.assert_ok((select count(*)=n from movements),'delivery has no stock mutation');
 perform pg_temp.assert_ok((select count(*)=1 from sales),'delivery creates no second sale');
 perform pg_temp.assert_ok((select points_lifetime=190 from customers where phone='01012345678'),'delivery loyalty awarded once');
 perform pg_temp.assert_ok(app_bill_get('sale',sid)->>'cust_code'='CWFTEST','online invoice fixed customer code');
 perform pg_temp.assert_ok((app_online_report(_cairo_today(),_cairo_today(),'whatsapp')->'totals'->>'sales_total')::numeric=264,'source financial report matches realized sales');
 perform pg_temp.assert_ok((app_online_report(_cairo_today(),_cairo_today(),'facebook')->'totals'->>'sales_total')::numeric=0,'other source excluded');
 perform pg_temp.assert_ok((_pay_calc(auth.uid(),date_trunc('month',_cairo_today())::date)->>'sales_total')::numeric=190,'online intake revenue for bonus excludes shipping');
end$$;
-- Voiding a shipped invoice preserves the order/return audit and reverses stock and loyalty once.
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$declare o uuid:=(select id from wf_test where name='order');s uuid;begin
 select sale_id into s from orders where id=o;perform app_sale_void(s,'اختبار إلغاء الفاتورة');perform app_sale_void(s,'ضغط مكرر');
 perform pg_temp.assert_ok((select points_lifetime=0 from customers where phone='01012345678'),'online void reverses loyalty once');
 perform pg_temp.assert_ok((select qty=98 from stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'online void restores dispatched quantity once');
 perform pg_temp.assert_ok((select qty=100 from stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3'),'online void restores gift once');
 perform pg_temp.assert_ok((select state='cancelled' from fulfillment_tasks where order_id=o),'void synchronizes fulfillment state');
end$$;
-- Website order assignment is created at intake; confirmation is required before physical dispatch.
select app_fulfillment_config('{"warehouse":"main","assignee":"22222222-2222-4222-8222-222222222222"}');
select set_config('request.jwt.claim.sub','',true);
do $$declare r jsonb;o uuid;req uuid:=gen_random_uuid();n int;begin
 select count(*) into n from movements;
 r:=site_place_order('[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2","qty":1}]','عميل موقع','01212345678',p_zone=>'القاهرة',p_address=>'العنوان بالتفصيل رقم 20',p_request=>req);o:=(r->>'order_id')::uuid;
 insert into wf_test values('website',o);
 perform pg_temp.assert_ok((site_place_order('[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2","qty":1}]','عميل موقع','01212345678',p_zone=>'القاهرة',p_address=>'العنوان بالتفصيل رقم 20',p_request=>req)->>'order_id')::uuid=o,'website retry identity');
 perform pg_temp.assert_ok((select count(*)=1 from fulfillment_tasks where order_id=o and assigned_to='22222222-2222-4222-8222-222222222222'),'website automatically assigned');
 perform pg_temp.assert_ok((select count(*)=n from movements),'website intake does not deduct stock');
 perform pg_temp.reject($q$select site_place_order('[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":1}]','عميل موقع','01212345678',p_zone=>'القاهرة',p_address=>'العنوان بالتفصيل رقم 20')$q$,'private product sold on website');
end$$;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select pg_temp.reject(format('select app_fulfillment_dispatch(%L,null,%L)',(select id from fulfillment_tasks where order_id=(select id from wf_test where name='website')),gen_random_uuid()),'website dispatch before coordinator confirmation');
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select pos_order_confirm((select id from wf_test where name='website'));
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select app_fulfillment_dispatch((select id from fulfillment_tasks where order_id=(select id from wf_test where name='website')),null,gen_random_uuid());
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$declare o uuid:=(select id from wf_test where name='website');s uuid;n int;begin
 select sale_id into s from orders where id=o;
 perform pg_temp.assert_ok((select total=274 and channel='website' from sales where id=s),'website realized at dispatch');
 select count(*) into n from movements;
 perform pg_temp.reject(format('select app_online_cancel(%L,%L,false,%L)',o,'طلب ملغي',gen_random_uuid()),'shipped cancellation without physical receipt');
 perform pg_temp.assert_ok((select count(*)=n from movements),'rejected cancellation no phantom stock');
 perform app_online_cancel(o,'رجعت البضاعة فعليًا',true,gen_random_uuid());
 perform app_online_cancel(o,'ضغط مكرر',true,gen_random_uuid());
 perform pg_temp.assert_ok((select voided_at is not null from sales where id=s),'returned shipped order financial void');
 perform pg_temp.assert_ok((select qty=98 from stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'),'shipped cancellation stock restored once');
end$$;
-- Insufficient stock must roll back an entire batch, even when earlier lines were available.
do $$declare t uuid;begin
 t:=app_transfer_plan('main','branch-test','22222222-2222-4222-8222-222222222222','[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":1},{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2","qty":999}]','اختبار فشل',gen_random_uuid());
 insert into wf_test values('shortage',t);
end$$;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$declare t uuid:=(select id from wf_test where name='shortage');n int;q int;begin
 select count(*) into n from movements;select qty into q from stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
 perform pg_temp.reject(format('select app_fulfillment_dispatch(%L,null,%L)',t,gen_random_uuid()),'insufficient stock accepted');
 perform pg_temp.assert_ok((select count(*)=n from movements),'batch rollback movements');
 perform pg_temp.assert_ok((select qty=q from stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'batch rollback quantities');
 perform pg_temp.assert_ok((select sum(dispatched_qty)=0 from fulfillment_items where task_id=t),'batch rollback line confirmations');
end$$;
-- Explicit permissions protect coordinator/report/config routes; new tables and helpers are private.
select pg_temp.reject($q$select app_fulfillment_config('{"warehouse":"main"}')$q$,'picker altered default warehouse');
select pg_temp.reject($q$select app_online_report(_cairo_today(),_cairo_today())$q$,'picker read financial report');
select pg_temp.assert_ok(not has_function_privilege('authenticated','_wf_book_order(uuid)','execute'),'private helper is not a client RPC');
select pg_temp.assert_ok(not has_table_privilege('authenticated','fulfillment_tasks','select'),'task table has no direct client grant');
select pg_temp.assert_ok((select relrowsecurity from pg_class where oid='fulfillment_tasks'::regclass),'tasks RLS enabled');
-- An assigned but deactivated worker cannot execute or read assignments.
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
update profiles set active=false where user_id='22222222-2222-4222-8222-222222222222';
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select pg_temp.reject('select app_fulfillment_list()','inactive worker read assignments');
select pg_temp.reject(format('select app_fulfillment_dispatch(%L,null,%L)',(select id from wf_test where name='shortage'),gen_random_uuid()),'inactive worker executed');
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
update profiles set active=true where user_id='22222222-2222-4222-8222-222222222222';
-- Stale browsers cannot bypass planned dispatch with the former immediate issue/online-sale endpoints.
select pg_temp.reject($q$select app_sell_pay_v7('main','[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":1}]',gen_random_uuid(),100,p_channel=>'whatsapp')$q$,'immediate online sale bypass');
select pg_temp.reject($q$select _voucher_post('issue','main','branch-test','[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":1}]','اختبار',gen_random_uuid(),null,null)$q$,'legacy immediate transfer bypass');
-- This test uses the real outbox guard. Targeted task notifications must not enqueue external messages.
create trigger trg_wf_test_wa after insert on notifications for each row execute function _wa_enqueue();
do $$declare n int;t uuid:=(select id from wf_test where name='shortage');begin
 select count(*) into n from wa_outbox;
 perform _wf_notify(t,'22222222-2222-4222-8222-222222222222','تكليف تجريبي','إشعار داخل النظام فقط');
 perform pg_temp.assert_ok((select count(*)=n from wa_outbox),'targeted notice never enters WhatsApp outbox');
end$$;
drop trigger trg_wf_test_wa on notifications;
-- Existing invoice-with-return cancellation remains correct under the new workflow.
do $$declare x jsonb;sale uuid;r uuid;q int;begin
 select qty into q from stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
 x:=app_sell_pay_v7('main','[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":3}]',gen_random_uuid(),300);sale:=(x->>'sale_id')::uuid;
 r:=app_return_add(sale,'[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":1}]','مرتجع اختبار',gen_random_uuid());
 perform app_sale_void(sale,'إلغاء فاتورة مرتبطة بمرتجع');
 perform pg_temp.assert_ok((select qty=q from stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'linked-return cancellation net stock');
 perform pg_temp.assert_ok((select count(*)=1 from returns where id=r and status='canceled' and canceled_by_sale),'linked return retained with cancellation marker');
end$$;
-- Assignment changes take effect immediately. A partial online cancellation reverses only dispatched stock.
do $$declare o uuid;begin
 o:=app_online_order_create('{"channel":"facebook","name":"عميل اختبار","phone":"01012345678","governorate":"القاهرة","address":"عنوان اختبار بالتفصيل","shipping":0,"discount":0}',
 '[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","qty":2}]','[]','22222222-2222-4222-8222-222222222222',gen_random_uuid());
 insert into wf_test values('partial-online',o);perform app_order_assign(o,'44444444-4444-4444-8444-444444444444');
 update orders set placed_at=now()-interval '10 days' where id=o;
end$$;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select pg_temp.reject(format('select app_fulfillment_dispatch(%L,null,%L)',(select id from fulfillment_tasks where order_id=(select id from wf_test where name='partial-online')),gen_random_uuid()),'old assignee retained execute access');
select set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
do $$declare t uuid:=(select id from fulfillment_tasks where order_id=(select id from wf_test where name='partial-online'));i uuid;begin
 select id into i from fulfillment_items where task_id=t;
 perform app_fulfillment_dispatch(t,jsonb_build_array(jsonb_build_object('item_id',i,'qty',1)),gen_random_uuid());
 perform pg_temp.assert_ok((select sale_id is null from orders where id=(select id from wf_test where name='partial-online')),'partially prepared online order not booked before carrier handoff');
end$$;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$declare o uuid:=(select id from wf_test where name='partial-online');n int;begin
 select count(*) into n from sales;perform app_online_cancel(o,'رجوع الصرف الجزئي',true,gen_random_uuid());
 perform pg_temp.assert_ok((select count(*)=n from sales),'partial cancellation creates no financial sale');
 perform pg_temp.assert_ok((select state='cancelled' from fulfillment_tasks where order_id=o),'partial task closed');
end$$;
-- Historical order registration dates and financial dispatch dates are deliberately different report periods.
do $$declare o uuid;begin
 o:=app_online_order_create('{"channel":"facebook","name":"عميل اختبار","phone":"01012345678","governorate":"القاهرة","address":"عنوان اختبار بالتفصيل","shipping":20,"discount":0}',
 '[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2","qty":1}]','[]','44444444-4444-4444-8444-444444444444',gen_random_uuid());
 insert into wf_test values('old-intake',o);update orders set placed_at=now()-interval '10 days' where id=o;
end$$;
select set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
select app_fulfillment_dispatch((select id from fulfillment_tasks where order_id=(select id from wf_test where name='old-intake')),null,gen_random_uuid());
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$declare r jsonb;begin
 r:=app_online_report(_cairo_today(),_cairo_today(),'facebook');
 perform pg_temp.assert_ok((r->'totals'->>'orders_count')::numeric=0,'orders use registration date');
 perform pg_temp.assert_ok((r->'totals'->>'sales_total')::numeric=220,'sales use current dispatch date');
end$$;
-- A bundle captures components at intake and dispatches that snapshot once, including after catalogue edits.
insert into products(id,code,name,price) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4','WF-BUNDLE','عرض اختبار',300);
insert into bundles(product_id) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4');
insert into bundle_items values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',2),('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',1);
do $$declare o uuid;begin
 o:=app_online_order_create('{"channel":"whatsapp","name":"عميل اختبار","phone":"01012345678","governorate":"القاهرة","address":"عنوان اختبار بالتفصيل","shipping":0,"discount":0}',
 '[{"product_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4","qty":1}]','[]','44444444-4444-4444-8444-444444444444',gen_random_uuid());
 insert into wf_test values('bundle',o);
 update bundle_items set qty=3 where bundle_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
end$$;
select set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
do $$declare t uuid:=(select id from fulfillment_tasks where order_id=(select id from wf_test where name='bundle'));q int;sid uuid;begin
 select qty into q from stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
 perform app_fulfillment_dispatch(t,null,gen_random_uuid());select sale_id into sid from orders where id=(select id from wf_test where name='bundle');
 perform pg_temp.assert_ok((select qty=q-2 from stock where location_id='main' and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'bundle dispatch uses planned component quantities');
 perform pg_temp.assert_ok((select qty=2 from sale_item_parts where sale_id=sid and product_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),'receipt component snapshot matches dispatched stock');
end$$;
rollback;
