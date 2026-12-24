-- دفعة 7: مرتبات الموظفين: إعدادات بتاريخ سريان، إجازات بإذن، سحب من المرتب، كشف الشهر، والاعتماد والصرف.
-- بيتشغل بعد 2026-12-29-1-batch6.sql. جداول ودوال جديدة بس، ومفيش بيانات أو دوال موجودة بتتغير، والتشغيل أكتر من مرة آمن.
-- المرتب يشوفه صاحبه والمدير بس (مش صلاحية people).
begin;
set local lock_timeout = '5s';

-- نسخة لكل شهر اتغير فيه حاجة، وبتفضل سارية لحد النسخة اللي بعدها
create table if not exists public.staff_pay(
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  base numeric(12,2) not null default 0 check (base >= 0),
  sale_pct numeric(5,2) not null default 0 check (sale_pct between 0 and 100),
  shift_start time,
  grace_min int not null default 15 check (grace_min between 0 and 240),
  off_days int[] not null default '{}' check (off_days <@ '{0,1,2,3,4,5,6}'),
  absence_amount numeric(12,2) not null default 0 check (absence_amount >= 0),
  late_amount numeric(12,2) not null default 0 check (late_amount >= 0),
  track_from date not null,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (user_id, month));

create table if not exists public.staff_leave(
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  day date not null,
  note text,
  created_by uuid,
  created_at timestamptz not null default now(),
  primary key (user_id, day));

-- صف = شهر معتمد. data لقطة الكشف وقت الاعتماد
create table if not exists public.staff_pay_months(
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  status text not null default 'approved' check (status in ('approved','paid')),
  net numeric not null,
  data jsonb not null,
  approved_by uuid,
  approved_at timestamptz not null default now(),
  paid_by uuid,
  paid_at timestamptz,
  primary key (user_id, month),
  check ((status = 'paid') = (paid_at is not null)));

do $$ declare t text; begin
  foreach t in array array['staff_pay','staff_leave','staff_pay_months'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- ========== مساعدات داخلية ==========
create or replace function public._pay_month1(p_year int, p_month int) returns date
language plpgsql immutable set search_path to 'public' as $$
begin
  if p_year is null or p_month is null or p_year not between 2020 and 2100 or p_month not between 1 and 12 then raise exception 'الشهر غير صحيح'; end if;
  return make_date(p_year, p_month, 1);
end $$;

-- صاحب المرتب أو المدير
create or replace function public._pay_can(p_user uuid) returns void
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if my_role() is null or p_user is null or (my_role() <> 'manager' and p_user <> auth.uid()) then raise exception 'غير مسموح'; end if;
  if not exists(select 1 from profiles where user_id = p_user) then raise exception 'الحساب مش موجود'; end if;
end $$;

create or replace function public._pay_boss(p_user uuid) returns void
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if my_role() is distinct from 'manager' then raise exception 'غير مسموح'; end if;
  perform _pay_can(p_user);
end $$;

create or replace function public._pay_eff(p_user uuid, p_month date) returns staff_pay
language sql stable security definer set search_path to 'public' as $$
  select s from staff_pay s where s.user_id = p_user and s.month <= p_month order by s.month desc limit 1
$$;

create or replace function public._pay_set_json(s staff_pay) returns jsonb
language sql stable set search_path to 'public' as $$
  select case when s.user_id is not null then jsonb_build_object('month',s.month,'base',s.base,'sale_pct',s.sale_pct,'shift_start',to_char(s.shift_start,'HH24:MI'),
    'grace_min',s.grace_min,'off_days',to_jsonb(s.off_days),'absence_amount',s.absence_amount,'late_amount',s.late_amount,'track_from',s.track_from) end
$$;

-- حساب الشهر من البيانات الحالية. استعلام واحد عشان كل الأرقام من نفس اللحظة
create or replace function public._pay_calc(p_user uuid, p_month date) returns jsonb
language sql stable security definer set search_path to 'public' as $$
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
  s as (select coalesce(sum(y.total) filter (where not web),0) v, coalesce(sum(y.total) filter (where web),0) wv from (select x.total, exists(select 1 from orders o where o.sale_id = x.id) web
    from sales x, r where x.user_id = p_user and x.created_at >= r.a and x.created_at < r.b) y),
  rt as (select coalesce(sum(y.total) filter (where not web),0) v, coalesce(sum(y.total) filter (where web),0) wv from (select x.total, exists(select 1 from orders o where o.sale_id = z.id) web
    from r, returns x join sales z on z.id = x.sale_id where z.user_id = p_user and x.status = 'posted' and x.created_at >= r.a and x.created_at < r.b) y),
  aj as (select coalesce(sum(x.amount) filter (where kind = 'bonus'),0) b, coalesce(sum(x.amount) filter (where kind = 'deduct'),0) d,
      coalesce(jsonb_agg(jsonb_build_object('day',x.day,'amount',x.amount,'note',x.note) order by x.day, x.created_at, x.id) filter (where kind = 'bonus'),'[]') bl,
      coalesce(jsonb_agg(jsonb_build_object('day',x.day,'amount',x.amount,'note',x.note) order by x.day, x.created_at, x.id) filter (where kind = 'deduct'),'[]') dl
    from staff_adjust x, r where x.user_id = p_user and x.day >= r.d1 and x.day < r.d2),
  -- السحب القديم من غير إجمالي بيتحسب من أصنافه، زي _day_close
  w0 as (select w.wdate, w.created_at, w.id, w.note, round(coalesce(w.total, (select sum(i.qty*coalesce(i.price,p.price,0)) from withdrawal_items i join products p on p.id = i.product_id where i.withdrawal_id = w.id), 0),2) v
    from withdrawals w, r where w.person_id = p_user and w.kind = 'salary' and w.wdate >= r.d1 and w.wdate < r.d2),
  wd as (select coalesce(sum(v),0) v, coalesce(jsonb_agg(jsonb_build_object('day',wdate,'total',v,'note',note) order by wdate, created_at, id),'[]') l from w0),
  m as (select coalesce(c.base,0) base, coalesce(c.sale_pct,0) pct, coalesce(c.absence_amount,0) aa, coalesce(c.late_amount,0) la, s.v - rt.v sn,
      round((s.v - rt.v) * coalesce(c.sale_pct,0) / 100, 2) cm, k.ab * coalesce(c.absence_amount,0) atot, k.lt * coalesce(c.late_amount,0) ltot from c, s, rt, k),
  z as (select m.base + m.cm + aj.b gross, aj.d + m.atot + m.ltot + wd.v ded from m, aj, wd)
  select jsonb_build_object('user_id',p_user,'year',extract(year from r.d1)::int,'month',extract(month from r.d1)::int,'configured',c.ok,'ended',r.d2 <= r.today,
    'base',m.base,'sales_total',s.v,'returns_total',rt.v,'sales_net',m.sn,'web_net',s.wv - rt.wv,'sale_pct',m.pct,'commission',m.cm,'bonus',aj.b,'deduct',aj.d,
    'absence_days',k.ab,'absence_amount',m.aa,'absence_total',m.atot,'late_days',k.lt,'late_minutes',k.lm,'late_amount',m.la,'late_total',m.ltot,
    'salary_withdrawals',wd.v,'gross',z.gross,'total_deduct',z.ded,'net',z.gross - z.ded,'bonuses',aj.bl,'deducts',aj.dl,'withdrawals',wd.l,
    'days',k.days,'present_days',k.pr,'leave_days',k.lv,'work_days',k.pr + k.ab,
    'shift_start',to_char(c.shift_start,'HH24:MI'),'grace_min',c.grace_min,'off_days',coalesce(to_jsonb(c.off_days),'[]'),'track_from',c.track_from)
  from r, c, k, s, rt, aj, wd, m, z
$$;

-- اللقطة لو الشهر معتمد، وإلا الحساب الحالي
create or replace function public._pay_view(p_user uuid, p_month date) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select data || jsonb_build_object('status',status,'approved_at',approved_at,'paid_at',paid_at) from staff_pay_months where user_id = p_user and month = p_month),
    _pay_calc(p_user, p_month) || '{"status":"open","approved_at":null,"paid_at":null}')
$$;

-- كل تعديل على مرتب شخص بيمشي واحد ورا التاني
create or replace function public._pay_lock(p_user uuid) returns void
language sql volatile set search_path to 'public' as $$ select pg_advisory_xact_lock(hashtextextended('pay:'||p_user, 0)) $$;

-- ========== الإعدادات ==========
create or replace function public.app_pay_get(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare m date := date_trunc('month', _cairo_today())::date; c staff_pay;
begin
  perform _pay_can(p_user);
  c := _pay_eff(p_user, m);
  return jsonb_build_object('user_id',p_user,'current',_pay_set_json(c),
    'upcoming',(select coalesce(jsonb_agg(_pay_set_json(s) order by s.month),'[]') from staff_pay s where s.user_id = p_user and s.month > m),
    'history',(select coalesce(jsonb_agg(_pay_set_json(s) order by s.month desc),'[]') from staff_pay s where s.user_id = p_user and s.month < c.month));
end $$;

create or replace function public.app_pay_set(p_user uuid, p_month date, p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare m date := date_trunc('month', p_month)::date; n staff_pay; k text; v jsonb; x numeric; top numeric; s text;
begin
  perform _pay_boss(p_user);
  if m is null or m < '2020-01-01' or m > _cairo_today() + 366 then raise exception 'الشهر غير صحيح'; end if;
  if p is null or jsonb_typeof(p) <> 'object' or p = '{}' then raise exception 'الإعدادات غير صحيحة'; end if;
  perform _pay_lock(p_user);
  if exists(select 1 from staff_pay_months where user_id = p_user and month = m) then raise exception 'مرتب الشهر ده معتمد، افتحه الأول'; end if;
  n := _pay_eff(p_user, m);
  if n.user_id is null then
    n.base := 0; n.sale_pct := 0; n.grace_min := 15; n.off_days := '{}'; n.absence_amount := 0; n.late_amount := 0; n.track_from := _cairo_today();
  end if;
  for k, v in select * from jsonb_each(p) loop
    if k in ('base','sale_pct','absence_amount','late_amount','grace_min') then
      if jsonb_typeof(v) <> 'number' then raise exception 'قيمة غير صحيحة: %', k; end if;
      x := v::numeric; top := case k when 'sale_pct' then 100 when 'grace_min' then 240 else 10000000 end;
      if x < 0 or x > top or x <> round(x, case k when 'grace_min' then 0 else 2 end) then raise exception 'قيمة غير صحيحة: %', k; end if;
      case k when 'base' then n.base := x; when 'sale_pct' then n.sale_pct := x; when 'absence_amount' then n.absence_amount := x;
        when 'late_amount' then n.late_amount := x; else n.grace_min := x; end case;
    elsif k = 'shift_start' then
      s := nullif(p->>k, '');
      if jsonb_typeof(v) not in ('string','null') or s !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'معاد الشغل غير صحيح'; end if;
      n.shift_start := s::time;
    elsif k = 'off_days' then
      if jsonb_typeof(v) <> 'array' then raise exception 'أيام الراحة غير صحيحة'; end if;
      if exists(select 1 from jsonb_array_elements(v) e where e::text !~ '^[0-6]$') then raise exception 'أيام الراحة غير صحيحة'; end if;
      n.off_days := array(select distinct e::int from jsonb_array_elements_text(v) e order by 1);
      if cardinality(n.off_days) > 6 then raise exception 'أيام الراحة غير صحيحة'; end if;
    elsif k = 'track_from' then
      s := p->>k;
      if jsonb_typeof(v) <> 'string' or s !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'تاريخ بداية الحساب غير صحيح'; end if;
      begin n.track_from := s::date; exception when others then raise exception 'تاريخ بداية الحساب غير صحيح'; end;
      if n.track_from < '2020-01-01' or n.track_from > _cairo_today() + 366 then raise exception 'تاريخ بداية الحساب غير صحيح'; end if;
    else raise exception 'إعداد مش معروف: %', left(k, 40);
    end if;
  end loop;
  insert into staff_pay values (p_user, m, n.base, n.sale_pct, n.shift_start, n.grace_min, n.off_days, n.absence_amount, n.late_amount, n.track_from, auth.uid(), now())
    on conflict (user_id, month) do update set base = excluded.base, sale_pct = excluded.sale_pct, shift_start = excluded.shift_start, grace_min = excluded.grace_min, off_days = excluded.off_days,
      absence_amount = excluded.absence_amount, late_amount = excluded.late_amount, track_from = excluded.track_from, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  return app_pay_get(p_user);
end $$;

-- ========== إجازة بإذن ==========
create or replace function public.app_leave_set(p_user uuid, p_day date, p_on boolean, p_note text default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare nt text := left(nullif(trim(coalesce(p_note,'')),''),300);
begin
  perform need('people',2);
  if not can_person(p_user::text, 2) then raise exception 'غير مسموح'; end if;
  if p_on is null or p_day is null or p_day < '2020-01-01' or p_day > _cairo_today() + 366 then raise exception 'اليوم غير صحيح'; end if;
  if p_on then
    insert into staff_leave(user_id, day, note, created_by) values (p_user, p_day, nt, auth.uid())
      on conflict (user_id, day) do update set note = excluded.note, created_by = excluded.created_by, created_at = now();
  else delete from staff_leave where user_id = p_user and day = p_day; nt := null; end if;
  return jsonb_build_object('day',p_day,'on',p_on,'note',nt);
end $$;

-- ========== سحب منتجات بنوعه: شخصي أو من المرتب ==========
-- نفس app_withdraw_add وصلاحياتها، والنوع بارامتر
create or replace function public.app_withdraw_add_v2(p_location text, p_person uuid, p_items jsonb, p_note text, p_request uuid default null, p_kind text default 'personal') returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare who uuid := coalesce(p_person, auth.uid());
begin
  perform need('wd',2); perform need_loc(p_location);
  if p_kind is null or p_kind not in ('personal','salary') then raise exception 'نوع السحب غير صحيح'; end if;
  if nullif(trim(coalesce(p_note,'')),'') is null then raise exception 'اكتب السبب'; end if;
  if who <> auth.uid() then
    perform need('people',1);
    if not can_person(who::text,1) or not exists(select 1 from profiles where user_id = who and active) then raise exception 'الشخص ده مش متاح'; end if;
  end if;
  return _withdraw_post(p_location, p_kind, who, _person_json(who)->>'name', p_items, p_note, null, p_request);
end $$;

-- ========== كشف الشهر ==========
create or replace function public.app_pay_month(p_user uuid, p_year int, p_month int) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare m date := _pay_month1(p_year, p_month); r jsonb;
begin
  perform _pay_can(p_user);
  r := _pay_view(p_user, m);
  if r->>'status' <> 'open' and my_role() = 'manager' then r := r || jsonb_build_object('live_net', _pay_calc(p_user, m)->'net'); end if;
  return r;
end $$;

create or replace function public.app_pay_approve(p_user uuid, p_year int, p_month int, p_expected_net numeric) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare m date := _pay_month1(p_year, p_month); r jsonb; old numeric;
begin
  perform _pay_boss(p_user);
  if p_expected_net is null then raise exception 'الصافي المتوقع ناقص'; end if;
  perform _pay_lock(p_user);
  select net into old from staff_pay_months where user_id = p_user and month = m;
  if found then
    if old <> p_expected_net then raise exception 'المرتب اتغير: الشهر معتمد بصافي %', old; end if;
    return app_pay_month(p_user, p_year, p_month);
  end if;
  r := _pay_calc(p_user, m);
  if not (r->>'ended')::boolean then raise exception 'الشهر لسه ماخلصش'; end if;
  if not (r->>'configured')::boolean then raise exception 'حدد إعدادات المرتب الأول'; end if;
  if (r->>'net')::numeric <> p_expected_net then raise exception 'المرتب اتغير: الصافي دلوقتي %، راجعه تاني', r->>'net'; end if;
  insert into staff_pay_months(user_id, month, net, data, approved_by) values (p_user, m, (r->>'net')::numeric, r, auth.uid());
  return app_pay_month(p_user, p_year, p_month);
end $$;

-- تسجيل إنه اتصرف بس، من غير مصروف
create or replace function public.app_pay_paid(p_user uuid, p_year int, p_month int) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare m date := _pay_month1(p_year, p_month);
begin
  perform _pay_boss(p_user);
  perform _pay_lock(p_user);
  if not exists(select 1 from staff_pay_months where user_id = p_user and month = m) then raise exception 'اعتمد المرتب الأول'; end if;
  update staff_pay_months set status = 'paid', paid_by = auth.uid(), paid_at = now() where user_id = p_user and month = m and status = 'approved';
  return app_pay_month(p_user, p_year, p_month);
end $$;

create or replace function public.app_pay_reopen(p_user uuid, p_year int, p_month int) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare m date := _pay_month1(p_year, p_month); st text;
begin
  perform _pay_boss(p_user);
  perform _pay_lock(p_user);
  select status into st from staff_pay_months where user_id = p_user and month = m;
  if st = 'paid' then raise exception 'المرتب اتصرف، مينفعش يتفتح'; end if;
  delete from staff_pay_months where user_id = p_user and month = m;
  return app_pay_month(p_user, p_year, p_month);
end $$;

create or replace function public.app_pay_all(p_year int, p_month int) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare m date := _pay_month1(p_year, p_month);
begin
  if my_role() is distinct from 'manager' then raise exception 'غير مسموح'; end if;
  return (with p as materialized (select f.user_id, f.photo, f.active, f.job, _person_json(f.user_id)->>'name' nm, _pay_view(f.user_id, m) v from profiles f
      where f.active or exists(select 1 from staff_pay_months x where x.user_id = f.user_id and x.month = m)),
    q as (select p.*, (v->>'configured')::boolean ok, (v->>'base')::numeric base, (v->>'commission')::numeric cm, (v->>'bonus')::numeric bn, (v->>'total_deduct')::numeric dd, (v->>'net')::numeric net from p)
    select jsonb_build_object('year',p_year,'month',p_month,'ended',(m + interval '1 month')::date <= _cairo_today(),
      'rows',coalesce(jsonb_agg(jsonb_build_object('user_id',q.user_id,'name',q.nm,'photo',q.photo,'job',j.name,'active',q.active,'configured',q.ok,'status',q.v->>'status',
        'base',q.base,'commission',q.cm,'bonus',q.bn,'deductions',q.dd,'net',q.net) order by q.ok desc, q.nm, q.user_id),'[]'),
      'totals',jsonb_build_object('count',count(*) filter (where ok),'base',coalesce(sum(base) filter (where ok),0),'commission',coalesce(sum(cm) filter (where ok),0),
        'bonus',coalesce(sum(bn) filter (where ok),0),'deductions',coalesce(sum(dd) filter (where ok),0),'net',coalesce(sum(net) filter (where ok),0)))
    from q left join jobs j on j.key = q.job);
end $$;

do $$ declare f record; begin
  for f in select oid::regprocedure p, proname n from pg_proc where pronamespace = 'public'::regnamespace and (proname ~ '^_pay_(month1|can|boss|eff|set_json|calc|view|lock)$'
      or proname in ('app_pay_set','app_pay_get','app_leave_set','app_withdraw_add_v2','app_pay_month','app_pay_approve','app_pay_paid','app_pay_reopen','app_pay_all')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.p);
    if f.n ~ '^app_' then execute format('grant execute on function %s to authenticated', f.p); end if;
  end loop;
end $$;

commit;
notify pgrst, 'reload schema';
