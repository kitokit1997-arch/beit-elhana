begin;
set local lock_timeout='5s';
create table work_cost_config(user_id uuid not null references profiles(user_id),starts date not null,day_minutes integer not null check(day_minutes between 1 and 1440),monthly_paid_days numeric(6,2) not null check(monthly_paid_days>0 and monthly_paid_days<=31),note text not null,created_by uuid not null,created_at timestamptz not null default now(),primary key(user_id,starts));
create table work_tasks(id uuid primary key default gen_random_uuid(),assigned_to uuid not null references profiles(user_id),work_day date not null,label text not null,activity text not null check(activity in('retail','receiving','transfer','online','general')),source_location text not null references locations(id),target_location text references locations(id),source_channel text check(source_channel in('site','whatsapp','facebook')),fulfillment_task_id uuid references fulfillment_tasks(id),receipt_id uuid references cost_receipts(id),supplier_id uuid references suppliers(id),state text not null default 'queued' check(state in('queued','running','done','canceled')),started_at timestamptz,ended_at timestamptz,minutes integer check(minutes between 1 and 1440),note text,created_by uuid not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),request_id uuid unique not null);
create index work_tasks_person_day on work_tasks(assigned_to,work_day);
create table work_days(id uuid primary key default gen_random_uuid(),user_id uuid not null references profiles(user_id),day date not null,location_id text not null references locations(id),budget_minutes integer not null check(budget_minutes between 1 and 1440),logged_minutes integer not null,base_cost numeric(18,2) not null,commission numeric(18,2) not null,cost_total numeric(18,2) not null,unallocated numeric(18,2) not null,snapshot jsonb not null,status text not null check(status in('approved','reopened')),approved_by uuid not null,approved_at timestamptz not null default now(),request_id uuid unique not null,unique(user_id,day));
create table work_audit(id uuid primary key default gen_random_uuid(),task_id uuid references work_tasks(id),day_id uuid references work_days(id),action text not null,actor uuid not null,at timestamptz not null default now(),before_data jsonb,after_data jsonb,reason text,request_id uuid unique);
alter table branch_charges add column work_day_id uuid references work_days(id);
alter table branch_charges add column work_task_id uuid references work_tasks(id);
alter table branch_allocations add column source_charge_id uuid references branch_charges(id);
create unique index branch_allocation_charge_source on branch_allocations(source_charge_id) where source_charge_id is not null and status='posted';
do $$declare t text;begin foreach t in array array['work_cost_config','work_tasks','work_days','work_audit'] loop execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from public,anon,authenticated',t);end loop;end$$;
create function _ops_work_can(t work_tasks,p_edit boolean default false) returns boolean language sql stable security definer set search_path=public as $$select coalesce(my_role() is not null and (t.assigned_to=auth.uid() or (my_perm('work')>=case when p_edit then 2 else 1 end and can_loc(t.source_location))),false)$$;
create function app_work_config(p_user uuid,p_starts date,p_minutes integer,p_paid_days numeric,p_note text) returns void language plpgsql security definer set search_path=public as $$declare old work_cost_config;begin
 perform need('work',3);if not exists(select 1 from profiles where user_id=p_user and active and can_loc(location_id)) or p_starts is null or length(trim(coalesce(p_note,'')))<3 then raise exception 'حدد الموظف والتاريخ ومرجع ساعات العمل';end if;
 select * into old from work_cost_config where user_id=p_user and starts=p_starts for update;
 insert into work_cost_config values(p_user,p_starts,p_minutes,p_paid_days,p_note,auth.uid(),now()) on conflict(user_id,starts) do update set day_minutes=excluded.day_minutes,monthly_paid_days=excluded.monthly_paid_days,note=excluded.note,created_by=auth.uid(),created_at=now();
 insert into work_audit(action,actor,before_data,after_data,reason) values('config',auth.uid(),to_jsonb(old),jsonb_build_object('user_id',p_user,'starts',p_starts,'minutes',p_minutes,'paid_days',p_paid_days),p_note);
end$$;
create function app_work_task_save(p jsonb,p_request uuid) returns uuid language plpgsql security definer set search_path=public as $$declare rid uuid:=coalesce(nullif(p->>'id','')::uuid,gen_random_uuid());who uuid:=coalesce(nullif(p->>'assigned_to','')::uuid,auth.uid());loc text:=p->>'source_location';dest text:=nullif(p->>'target_location','');act text:=p->>'activity';ch text:=nullif(p->>'source_channel','');dt date:=coalesce((p->>'work_day')::date,_cairo_today());ft fulfillment_tasks;old work_tasks;link uuid:=nullif(p->>'fulfillment_task_id','')::uuid;begin
 if my_role() is null or p_request is null then raise exception 'غير مسموح أو رقم العملية ناقص';end if;perform pg_advisory_xact_lock(hashtext(p_request::text));select * into old from work_tasks where request_id=p_request;if found then if old.created_by is distinct from auth.uid() then raise exception 'رقم العملية مستخدم';end if;return old.id;end if;
 if link is not null then
  select * into ft from fulfillment_tasks where id=link;if not found or (not _wf_allowed(ft) and my_perm('work')<2) then raise exception 'التكليف المرتبط غير متاح';end if;
  loc:=ft.from_location;dest:=ft.to_location;act:=case when ft.kind='order' then 'online' else 'transfer' end;ch:=(select channel from orders where id=ft.order_id);who:=ft.assigned_to;
 else perform need_loc(loc);end if;
 if who is distinct from auth.uid() then perform need('work',2);perform need_loc(loc);end if;
 if not exists(select 1 from profiles where user_id=who and active) or length(trim(coalesce(p->>'label','')))<3 or dt>_cairo_today()+31 or dt<_cairo_today()-366 then raise exception 'راجع الموظف والتاريخ واسم المهمة';end if;
 if dest is not null and link is null then perform need_loc(dest);end if;if act='transfer' and dest is null then raise exception 'حدد الفرع المستفيد';end if;
 perform pg_advisory_xact_lock(hashtext('work-person:'||who::text));
 if exists(select 1 from work_days where user_id=who and day=dt and status='approved') then raise exception 'توزيع اليوم معتمد؛ افتحه للمراجعة أولًا';end if;
 select * into old from work_tasks where id=rid for update;if found then
  if not _ops_work_can(old,true) or old.assigned_to<>who or old.state<>'queued' then raise exception 'المهمة بدأت؛ صحح وقت التنفيذ أو ألغها بسبب محفوظ';end if;
 end if;
 insert into work_tasks(id,assigned_to,work_day,label,activity,source_location,target_location,source_channel,fulfillment_task_id,receipt_id,supplier_id,note,created_by,request_id)
 values(rid,who,dt,left(trim(p->>'label'),200),act,loc,dest,ch,link,nullif(p->>'receipt_id','')::uuid,nullif(p->>'supplier_id','')::uuid,left(p->>'note',1000),auth.uid(),p_request)
 on conflict(id) do update set label=excluded.label,activity=excluded.activity,source_location=excluded.source_location,target_location=excluded.target_location,source_channel=excluded.source_channel,receipt_id=excluded.receipt_id,supplier_id=excluded.supplier_id,note=excluded.note,updated_at=now();
 insert into work_audit(task_id,action,actor,before_data,after_data,reason) values(rid,'task',auth.uid(),to_jsonb(old),p,p->>'note');
 if who<>auth.uid() then insert into notifications(kind,topic,title,body,ref,location_id,target_user,audience,actor_user_id,actor_name,channel) values('work','work','مهمة عمل: '||(p->>'label'),'سجل وقت التنفيذ الفعلي بعد إنجاز المهمة.',rid,loc,who,'user',auth.uid(),my_name(),'inapp');end if;return rid;
end$$;
create function app_work_start(p_task uuid) returns void language plpgsql security definer set search_path=public as $$declare t work_tasks;begin
 if my_role() is null then raise exception 'غير مسموح';end if;select * into t from work_tasks where id=p_task;if not found or not _ops_work_can(t,true) then raise exception 'غير مسموح';end if;perform pg_advisory_xact_lock(hashtext('work-person:'||t.assigned_to::text));select * into t from work_tasks where id=p_task for update;
 if not found or not _ops_work_can(t,true) or t.state not in('queued','running') then raise exception 'المهمة غير متاحة للبدء';end if;if t.state='running' then return;end if;
 if t.work_day<>_cairo_today() or exists(select 1 from work_tasks where assigned_to=t.assigned_to and state='running') or exists(select 1 from work_days where user_id=t.assigned_to and day=t.work_day and status='approved') then raise exception 'راجع يوم المهمة وأغلق المؤقت السابق قبل البدء';end if;
 update work_tasks set state='running',started_at=now(),updated_at=now() where id=p_task;
 insert into work_audit(task_id,action,actor) values(p_task,'started',auth.uid());
end$$;
create function app_work_finish(p_task uuid,p_minutes integer,p_started timestamptz,p_ended timestamptz,p_note text,p_request uuid) returns void language plpgsql security definer set search_path=public as $$declare t work_tasks;start_at timestamptz;end_at timestamptz;mins integer;budget integer;begin
 if my_role() is null or p_request is null then raise exception 'غير مسموح';end if;perform pg_advisory_xact_lock(hashtext(p_request::text));if exists(select 1 from work_audit where request_id=p_request and actor=auth.uid() and task_id=p_task) then return;end if;
 select * into t from work_tasks where id=p_task;if not found or not _ops_work_can(t,true) then raise exception 'المهمة غير متاحة';end if;perform pg_advisory_xact_lock(hashtext('work-person:'||t.assigned_to::text));select * into t from work_tasks where id=p_task for update;if not found or t.state='canceled' then raise exception 'المهمة غير متاحة';end if;
 if exists(select 1 from work_days where user_id=t.assigned_to and day=t.work_day and status='approved') then raise exception 'اليوم معتمد؛ افتحه أولًا قبل تعديل الوقت';end if;
 start_at:=coalesce(p_started,t.started_at);end_at:=coalesce(p_ended,case when t.state='running' then now() end);
 if p_minutes is not null then mins:=p_minutes;start_at:=p_started;end_at:=p_ended;else
  if start_at is null or end_at is null or end_at<=start_at then raise exception 'أكمل وقت البدء والانتهاء أو اكتب المدة الفعلية';end if;mins:=ceil(extract(epoch from end_at-start_at)/60)::integer;
 end if;
 if mins not between 1 and 1440 or length(trim(coalesce(p_note,'')))<3 or t.work_day>_cairo_today() then raise exception 'راجع مدة العمل واكتب وصف التنفيذ';end if;
 if start_at is not null and end_at is not null then
  if end_at<=start_at or end_at>now()+interval '5 minutes' or (start_at at time zone 'Africa/Cairo')::date<>t.work_day or (end_at-interval '1 millisecond' at time zone 'Africa/Cairo')::date<>t.work_day or abs(ceil(extract(epoch from end_at-start_at)/60)-mins)>1 then raise exception 'راجع توقيت المهمة؛ المهام الممتدة ليوم آخر تسجل لكل يوم على حدة';end if;
  if exists(select 1 from work_tasks w where w.assigned_to=t.assigned_to and w.work_day=t.work_day and w.id<>t.id and w.state='done' and w.started_at is not null and w.ended_at is not null and tstzrange(w.started_at,w.ended_at,'[)')&&tstzrange(start_at,end_at,'[)')) then raise exception 'وقت المهمة يتداخل مع مهمة مسجلة؛ نفس الدقيقة لا تحمل مرتين';end if;
 end if;
 if mins+(select coalesce(sum(minutes),0) from work_tasks where assigned_to=t.assigned_to and work_day=t.work_day and state='done' and id<>t.id)>1440 then raise exception 'مجموع الدقائق يتجاوز اليوم';end if;
 update work_tasks set state='done',started_at=start_at,ended_at=end_at,minutes=mins,note=left(p_note,1000),updated_at=now() where id=p_task;
 insert into work_audit(task_id,action,actor,before_data,after_data,reason,request_id) values(p_task,'finished',auth.uid(),to_jsonb(t),jsonb_build_object('minutes',mins,'started_at',start_at,'ended_at',end_at),p_note,p_request);
end$$;
create function app_work_cancel(p_task uuid,p_reason text) returns void language plpgsql security definer set search_path=public as $$declare t work_tasks;begin
 select * into t from work_tasks where id=p_task;if not found or not _ops_work_can(t,true) then raise exception 'غير مسموح';end if;perform pg_advisory_xact_lock(hashtext('work-person:'||t.assigned_to::text));select * into t from work_tasks where id=p_task for update;if not found or not _ops_work_can(t,true) then raise exception 'غير مسموح';end if;if t.state='canceled' then return;end if;
 if exists(select 1 from work_days where user_id=t.assigned_to and day=t.work_day and status='approved') or length(trim(coalesce(p_reason,'')))<3 then raise exception 'اليوم معتمد أو سبب الإلغاء ناقص';end if;
 update work_tasks set state='canceled',updated_at=now() where id=p_task;insert into work_audit(task_id,action,actor,before_data,reason) values(p_task,'canceled',auth.uid(),to_jsonb(t),p_reason);
end$$;
create function _ops_work_quote(p_user uuid,p_day date) returns jsonb language plpgsql stable security definer set search_path=public as $$declare cfg work_cost_config;pay staff_pay;calc jsonb;base numeric;adj numeric;late numeric:=0;mon date:=date_trunc('month',p_day)::date;begin
 select * into cfg from work_cost_config where user_id=p_user and starts<=p_day order by starts desc limit 1;select * into pay from _pay_eff(p_user,mon);
 if cfg.user_id is null or pay.user_id is null then return jsonb_build_object('configured',false,'reason','حدد المرتب وساعات اليوم وأيام الأجر المعتمدة للشهر قبل اعتماد توزيع التكلفة');end if;
 calc:=coalesce((select data from staff_pay_months where user_id=p_user and month=mon and status in('approved','paid')),_pay_calc(p_user,mon));
 base:=case when pay.pay_mode='daily' then pay.daily_rate else pay.base/cfg.monthly_paid_days end;
 select coalesce(sum(case when kind='bonus' then amount else -amount end),0) into adj from staff_adjust where user_id=p_user and day=p_day;
 select case when x->>'state'='late' then coalesce(pay.late_amount,0) else 0 end into late from jsonb_array_elements(calc->'days') x where x->>'day'=p_day::text;
 return jsonb_build_object('configured',true,'day_minutes',cfg.day_minutes,'monthly_paid_days',cfg.monthly_paid_days,'pay_mode',pay.pay_mode,'base_cost',greatest(round(base+adj-coalesce(late,0),2),0),'base_only',round(base,2),'adjustments',adj,'late',coalesce(late,0),'sale_pct',coalesce(pay.sale_pct,0),
 'month_earned',greatest((calc->>'net')::numeric+coalesce((calc->>'advance_total')::numeric,0)+coalesce((calc->>'salary_withdrawals')::numeric,0),0),'payroll',jsonb_build_object('gross',calc->'gross','deduct',calc->'deduct','absence_total',calc->'absence_total','late_total',calc->'late_total'),'config',to_jsonb(cfg));
end$$;
create function app_work_approve(p_user uuid,p_day date,p_reason text,p_request uuid,p_budget_minutes integer default null) returns uuid language plpgsql security definer set search_path=public as $$declare wd work_days;q jsonb;task work_tasks;loc text;mins integer;budget integer;base numeric;commission numeric:=0;part numeric;used numeric:=0;unassigned numeric;cm record;center text;target text;mon date:=date_trunc('month',p_day)::date;begin
 perform need('work',3);if p_request is null or p_day is null or p_day>_cairo_today() or length(trim(coalesce(p_reason,'')))<3 then raise exception 'راجع اليوم واكتب سبب الاعتماد';end if;perform pg_advisory_xact_lock(hashtext('work-person:'||p_user::text));perform pg_advisory_xact_lock(hashtext('work-approve:'||p_user::text||mon::text));
 select * into wd from work_days where request_id=p_request;if found then if wd.approved_by is distinct from auth.uid() then raise exception 'رقم العملية مستخدم';end if;return wd.id;end if;
 select location_id into loc from profiles where user_id=p_user and active;if not found then raise exception 'الموظف غير متاح';end if;perform need_loc(loc);
 select * into wd from work_days where user_id=p_user and day=p_day for update;if found and wd.status='approved' then raise exception 'اليوم معتمد بالفعل؛ افتحه لتصحيح التوزيع';end if;
 if not exists(select 1 from attendance where user_id=p_user and day=p_day) then raise exception 'سجل الحضور الفعلي أو صححه إداريًا قبل اعتماد تكلفة اليوم';end if;
 q:=_ops_work_quote(p_user,p_day);if not (q->>'configured')::boolean then raise exception '%',q->>'reason';end if;
 budget:=coalesce(p_budget_minutes,(q->>'day_minutes')::integer);base:=(q->>'base_cost')::numeric;
 select coalesce(sum(minutes),0) into mins from work_tasks where assigned_to=p_user and work_day=p_day and state='done';
 if budget not between 1 and 1440 or mins>budget or exists(select 1 from work_tasks where assigned_to=p_user and work_day=p_day and state='running') then raise exception 'أغلق المؤقتات وراجع الدقائق؛ المجموع لا يتجاوز وقت اليوم المعتمد';end if;
 -- Sales bonus belongs to the actual branch/channel, independent of how base time was spent.
 select coalesce(sum(v),0) into commission from(
  select round((s.total-coalesce(o.shipping,0))*(q->>'sale_pct')::numeric/100,2) v from posted_sales s left join orders o on o.sale_id=s.id where s.user_id=p_user and (s.created_at at time zone 'Africa/Cairo')::date=p_day and _ops_channel(s.id)<>'site'
  union all select -round(r.total*(q->>'sale_pct')::numeric/100,2) from returns r join posted_sales s on s.id=r.sale_id where s.user_id=p_user and r.status='posted' and (r.created_at at time zone 'Africa/Cairo')::date=p_day and _ops_channel(s.id)<>'site') x;
 if base+commission+(select coalesce(sum(cost_total),0) from work_days where user_id=p_user and day>=mon and day<mon+interval '1 month' and status='approved')>(q->>'month_earned')::numeric+0.01 then raise exception 'التحميل يتجاوز الأجر المستحق في كشف الشهر؛ راجع أيام وساعات الأجر والتوزيعات السابقة';end if;
 insert into work_days(user_id,day,location_id,budget_minutes,logged_minutes,base_cost,commission,cost_total,unallocated,snapshot,status,approved_by,request_id) values(p_user,p_day,loc,budget,mins,base,commission,base+commission,0,q,'approved',auth.uid(),p_request)
 on conflict(user_id,day) do update set location_id=excluded.location_id,budget_minutes=excluded.budget_minutes,logged_minutes=excluded.logged_minutes,base_cost=excluded.base_cost,commission=excluded.commission,cost_total=excluded.cost_total,snapshot=excluded.snapshot,status='approved',approved_by=auth.uid(),approved_at=now(),request_id=excluded.request_id returning * into wd;
 for task in select * from work_tasks where assigned_to=p_user and work_day=p_day and state='done' order by id loop
  perform need_loc(task.source_location);target:=case when task.activity='transfer' then task.target_location else task.source_location end;perform need_loc(target);
  center:=case when task.activity='online' then 'online' when task.activity in('receiving','general') then 'warehouse' else 'branch' end;
  part:=floor(base*100*task.minutes/budget)/100;used:=used+part;
  insert into branch_charges(location_id,category,amount,period_from,period_to,mode,note,created_by,request_id,cost_center,source_channel,work_day_id,work_task_id)
  values(target,'wages',part,p_day,p_day,'additional','وقت عمل: '||task.label||' · '||task.minutes||' دقيقة',auth.uid(),gen_random_uuid(),center,case when center='online' then task.source_channel end,wd.id,task.id);
 end loop;
 unassigned:=base-used;
 if unassigned<>0 then
  if mins=budget and used>0 then update branch_charges set amount=amount+unassigned where id=(select id from branch_charges where work_day_id=wd.id order by id limit 1);unassigned:=0;
  else insert into branch_charges(location_id,category,amount,period_from,period_to,mode,note,created_by,request_id,cost_center,work_day_id) values(loc,'wages',unassigned,p_day,p_day,'additional','أجر وقت غير موزع · يحتاج مراجعة: '||_wf_person(p_user),auth.uid(),gen_random_uuid(),'warehouse',wd.id);end if;
 end if;
 for cm in with x as(
  select s.location_id,_ops_channel(s.id) channel,round((s.total-coalesce(o.shipping,0))*(q->>'sale_pct')::numeric/100,2) v from posted_sales s left join orders o on o.sale_id=s.id where s.user_id=p_user and (s.created_at at time zone 'Africa/Cairo')::date=p_day and _ops_channel(s.id)<>'site'
  union all select s.location_id,_ops_channel(s.id),-round(r.total*(q->>'sale_pct')::numeric/100,2) from returns r join posted_sales s on s.id=r.sale_id where s.user_id=p_user and r.status='posted' and (r.created_at at time zone 'Africa/Cairo')::date=p_day and _ops_channel(s.id)<>'site')
  select location_id,channel,sum(v) amount from x group by location_id,channel having sum(v)<>0 loop
  perform need_loc(cm.location_id);
  insert into branch_charges(location_id,category,amount,period_from,period_to,mode,note,created_by,request_id,cost_center,source_channel,work_day_id) values(cm.location_id,'wages',cm.amount,p_day,p_day,'additional','بونص مبيعات فعلي · '||_wf_person(p_user),auth.uid(),gen_random_uuid(),case when cm.channel='branch' then 'branch' else 'online' end,case when cm.channel<>'branch' then cm.channel end,wd.id);
 end loop;
 update work_days set unallocated=unassigned where id=wd.id;
 insert into work_audit(day_id,action,actor,after_data,reason,request_id) values(wd.id,'approved',auth.uid(),to_jsonb(wd)||jsonb_build_object('unallocated',unassigned),p_reason,p_request);return wd.id;
end$$;
create function app_work_reopen(p_user uuid,p_day date,p_reason text) returns void language plpgsql security definer set search_path=public as $$declare wd work_days;c branch_charges;begin
 perform need('work',3);perform pg_advisory_xact_lock(hashtext('work-person:'||p_user::text));select * into wd from work_days where user_id=p_user and day=p_day for update;if not found or wd.status='reopened' then return;end if;perform need_loc(wd.location_id);
 if length(trim(coalesce(p_reason,'')))<3 then raise exception 'اكتب سبب إعادة الفتح';end if;
 if exists(select 1 from branch_allocations a join branch_charges source_cost on source_cost.id=a.source_charge_id where source_cost.work_day_id=wd.id and a.status='posted') then raise exception 'ألغ التوزيع المشترك الناتج من اليوم أولًا؛ أصل الأجر محفوظ';end if;
 for c in select * from branch_charges where work_day_id=wd.id loop perform need_loc(c.location_id);end loop;
 update branch_charges set status='canceled',canceled_at=now(),canceled_by=auth.uid() where work_day_id=wd.id and status='posted';update work_days set status='reopened' where id=wd.id;
 insert into work_audit(day_id,action,actor,before_data,reason) values(wd.id,'reopened',auth.uid(),to_jsonb(wd),p_reason);
end$$;
create function app_work_report(p_from date,p_to date,p_user uuid default null) returns jsonb language plpgsql stable security definer set search_path=public as $$declare who uuid:=coalesce(p_user,auth.uid());all_people boolean:=p_user is null and my_perm('work')>=2;financial boolean:=my_perm('work')>=3 or greatest(my_perm('costs'),my_perm('branch_fin'))>=1;begin
 if my_role() is null or p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then raise exception 'راجع الفترة';end if;
 if who<>auth.uid() and not(my_perm('work')>=1 and exists(select 1 from profiles where user_id=who and can_loc(location_id))) then raise exception 'غير مسموح';end if;
 return jsonb_build_object('from',p_from,'to',p_to,'can_cost',financial,'suppliers',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by name),'[]') from suppliers where my_perm('work')>=2),'people',(select coalesce(jsonb_agg(jsonb_build_object('id',p.user_id,'name',_wf_person(p.user_id),'location_id',p.location_id) order by p.full_name),'[]') from profiles p where p.active and (p.user_id=auth.uid() or (my_perm('work')>=2 and can_loc(p.location_id)))),
 'tasks',(select coalesce(jsonb_agg(to_jsonb(t)||jsonb_build_object('employee',_wf_person(t.assigned_to),'creator',_wf_person(t.created_by)) order by work_day desc,created_at desc),'[]') from work_tasks t where t.work_day between p_from and p_to and _ops_work_can(t) and (all_people or t.assigned_to=who)),
 'days',(select coalesce(jsonb_agg((case when financial or d.user_id=auth.uid() then to_jsonb(d) else to_jsonb(d)-array['base_cost','commission','cost_total','unallocated','snapshot'] end)||jsonb_build_object('employee',_wf_person(d.user_id)) order by day desc),'[]') from work_days d where day between p_from and p_to and (d.user_id=auth.uid() or (my_perm('work')>=1 and can_loc(location_id))) and (all_people or user_id=who)),
 'configs',(select coalesce(jsonb_agg(to_jsonb(c)),'[]') from work_cost_config c join profiles p on p.user_id=c.user_id where c.user_id=auth.uid() or (my_perm('work')>=2 and can_loc(p.location_id))),
 'quote',case when not all_people and (financial or who=auth.uid()) then _ops_work_quote(who,p_to) end,
 'month_reconciliation',case when not all_people and (financial or who=auth.uid()) then jsonb_build_object('earned',_ops_work_quote(who,p_to)->'month_earned','allocated',(select coalesce(sum(cost_total),0) from work_days where user_id=who and day>=date_trunc('month',p_to)::date and day<date_trunc('month',p_to)::date+interval '1 month' and status='approved')) end,
 'audit',(select coalesce(jsonb_agg((case when financial or (who=auth.uid() and not all_people) then to_jsonb(a) else to_jsonb(a)-array['before_data','after_data'] end)||jsonb_build_object('actor_name',_wf_person(a.actor)) order by at desc),'[]') from work_audit a where ((task_id is not null and exists(select 1 from work_tasks t where t.id=a.task_id and _ops_work_can(t) and t.work_day between p_from and p_to and (all_people or t.assigned_to=who))) or (day_id is not null and exists(select 1 from work_days d where d.id=a.day_id and d.day between p_from and p_to and (d.user_id=auth.uid() or (my_perm('work')>=1 and can_loc(d.location_id))) and (all_people or d.user_id=who))))) );
end$$;
do $$declare r record;begin for r in select p.oid::regprocedure sig,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (p.proname like '\_ops\_%' escape '\' or p.proname like 'app_work_%') loop execute 'revoke all on function '||r.sig||' from public,anon,authenticated';if r.proname like 'app_%' then execute 'grant execute on function '||r.sig||' to authenticated';end if;end loop;end$$;
notify pgrst,'reload schema';
commit;
