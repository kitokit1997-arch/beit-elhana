-- Cashier operations upgrade. Apply only after review; no production data is deleted.
-- Requires the existing staff-pay migration. All changes are transactional.
begin;
set local lock_timeout = '5s';
alter table public.sales add column if not exists voided_at timestamptz,
 add column if not exists voided_by uuid, add column if not exists void_reason text,
 add column if not exists channel text not null default 'branch' check (channel in ('branch','whatsapp','facebook','website')),
 add column if not exists seller_code text;
alter table public.returns add column if not exists canceled_by_sale boolean not null default false;
create or replace view public.posted_sales with (security_invoker = true) as select * from public.sales where voided_at is null;
revoke all on public.posted_sales from public,anon,authenticated;
-- Access to the view is through the existing authorized reporting RPCs.
alter table public.profiles add column if not exists employee_code text;
create sequence if not exists public.employee_code_seq;
alter table public.profiles alter column employee_code set default ('E' || lpad(nextval('public.employee_code_seq')::text,6,'0'));
update public.profiles set employee_code = 'E' || lpad(nextval('public.employee_code_seq')::text,6,'0') where employee_code is null;
alter table public.profiles alter column employee_code set not null;
create unique index if not exists profiles_employee_code_key on public.profiles(employee_code);
alter table public.products add column if not exists site_visible boolean not null default true;
alter table public.products add column if not exists description text;
alter table public.staff_pay add column if not exists pay_mode text not null default 'monthly' check (pay_mode in ('monthly','daily')),
 add column if not exists daily_rate numeric(12,2) not null default 0 check (daily_rate >= 0);
create table if not exists public.staff_advances(
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(user_id),
 day date not null, amount numeric(12,2) not null check (amount > 0), note text not null,
 request_id uuid not null unique, created_by uuid not null, created_at timestamptz not null default now(),
 canceled_at timestamptz, canceled_by uuid);
alter table public.staff_advances enable row level security;
revoke all on public.staff_advances from public,anon,authenticated;
create index if not exists staff_advances_user_day on public.staff_advances(user_id,day);
create table if not exists public.attendance_audit(
 id bigint generated always as identity primary key, user_id uuid not null, day date not null,
 action text not null, before_data jsonb, after_data jsonb, actor uuid, at timestamptz not null default now());
alter table public.attendance_audit enable row level security;
revoke all on public.attendance_audit from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public._loc_sums(p_loc text, p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with r as (select p_from::timestamp at time zone 'Africa/Cairo' a, (p_to+1)::timestamp at time zone 'Africa/Cairo' b),
  s as (select count(*) n, coalesce(sum(total),0) total, coalesce(sum(discount_amount),0) disc from public.posted_sales, r where location_id = p_loc and created_at >= a and created_at < b),
  rt as (select count(*) n, coalesce(sum(x.total),0) total from r, returns x left join public.posted_sales z on z.id = x.sale_id
    where x.status = 'posted' and coalesce(x.location_id, z.location_id) = p_loc and x.created_at >= a and x.created_at < b),
  e as (select coalesce(sum(amount),0) v from expenses where location_id = p_loc and expense_date between p_from and p_to)
  select jsonb_build_object('sales',jsonb_build_object('count',s.n,'total',s.total,'discount',s.disc,'avg',case when s.n > 0 then round(s.total/s.n,2) else 0 end,
    'returns',rt.total,'returns_count',rt.n),'expenses',e.v,'net',s.total - rt.total - e.v) from s, rt, e
$function$
;

CREATE OR REPLACE FUNCTION public.app_loc_card(p_location text, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare l locations; f date := coalesce(p_from, _cairo_today()); t date := coalesce(p_to, p_from, _cairo_today()); pv jsonb;
begin
  perform need('rep',1); perform need_loc(p_location);
  select * into l from locations where id = p_location;
  if not found then raise exception 'المكان مش موجود'; end if;
  if t < f then raise exception 'نهاية المدة لازم تكون بعد بدايتها'; end if;
  if t - f > 91 then raise exception 'أقصى مدة 92 يوم'; end if;
  pv := _loc_sums(l.id, f - (t - f + 1), f - 1);
  return jsonb_build_object('id',l.id,'name',l.name,'closed',l.closed,'kind',case when l.id like 'od-%' then 'open_day' when l.is_main then 'main' else 'branch' end,'from',f,'to',t)
    || _loc_sums(l.id, f, t) || jsonb_build_object('prev',jsonb_build_object('total',pv->'sales'->'total','net',pv->'net'))
    || (with s as (select x.* from public.posted_sales x where x.location_id = l.id and x.created_at >= f::timestamp at time zone 'Africa/Cairo' and x.created_at < (t+1)::timestamp at time zone 'Africa/Cairo'),
      u as (select user_id, count(*) n, sum(total) v from s where user_id is not null group by 1),
      p as (select q.*, coalesce(q.location_id = l.id or l.id = any(q.locs), false) or exists(select 1 from open_day_users ou join open_days o on o.id = ou.open_day_id
          where ou.user_id = q.user_id and o.location_id = l.id) assigned from profiles q)
      select jsonb_build_object(
        'staff',(select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'name',_person_json(p.user_id)->>'name','job',j.name,'job_key',p.job,'custom_perms',p.perms is not null,
            'photo',p.photo,'active',p.active,'assigned',p.assigned,'bills',coalesce(u.n,0),'total',coalesce(u.v,0)) order by p.assigned desc, p.active desc, coalesce(u.v,0) desc, p.username),'[]')
          from p left join u on u.user_id = p.user_id left join jobs j on j.key = p.job where p.assigned or u.n > 0),
        'days',(select jsonb_agg(jsonb_build_object('day',d.d::date,'total',coalesce(x.v,0)) order by d.d) from generate_series(f::timestamp, t::timestamp, interval '1 day') d(d)
          left join (select (created_at at time zone 'Africa/Cairo')::date dd, sum(total) v from s group by 1) x on x.dd = d.d::date),
        'top',(select coalesce(jsonb_agg(jsonb_build_object('product_id',x.id,'name',x.name,'size_label',x.size_label,'image',x.image,'qty',x.q,'total',x.v) order by x.q desc, x.code),'[]')
          from (select p.id, p.name, p.size_label, p.image, p.code, sum(si.qty) q, sum(si.qty*si.price) v from s join sale_items si on si.sale_id = s.id join products p on p.id = si.product_id
            group by p.id order by q desc, p.code limit 10) x)))
    || jsonb_build_object('stock',(select jsonb_build_object('pieces',coalesce(sum(k.qty),0),'products',count(*) filter (where k.qty > 0),'value',coalesce(sum(k.qty*coalesce(p.price,0)),0),
        'low',coalesce(jsonb_agg(jsonb_build_object('product_id',p.id,'name',p.name,'size_label',p.size_label,'qty',k.qty) order by k.qty, p.code)
          filter (where k.qty <= 3 and p.active and not exists(select 1 from bundles b where b.product_id = p.id)),'[]'))
      from stock k join products p on p.id = k.product_id where k.location_id = l.id));
end $function$
;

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
  s as (select coalesce(sum(y.total) filter (where not web),0) v, coalesce(sum(y.total) filter (where web),0) wv from (select x.total, exists(select 1 from orders o where o.sale_id = x.id) web
    from public.posted_sales x, r where x.user_id = p_user and x.created_at >= r.a and x.created_at < r.b) y),
  rt as (select coalesce(sum(y.total) filter (where not web),0) v, coalesce(sum(y.total) filter (where web),0) wv from (select x.total, exists(select 1 from orders o where o.sale_id = z.id) web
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
$function$
;

CREATE OR REPLACE FUNCTION public._od_stats(p_loc text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- المبعوت = كل الوارد ناقص الأذونات المعكوسة
  with m as (select x.product_id, sum(x.qty) sent from movements x left join voucher_requests v on v.id = x.ref and x.kind = 'adjust'
      where x.location_id = p_loc and (x.kind in ('issue_in','receive') or v.to_location = p_loc) group by 1),
  k as (select product_id, coalesce(m.sent,0) sent, coalesce(s.qty,0) "left" from m full join (select * from stock where location_id = p_loc) s using (product_id))
  select jsonb_build_object('items',(select coalesce(jsonb_agg(jsonb_build_object('product_id',p.id,'name',p.name,'size_label',p.size_label,'sent',k.sent,'left',k."left") order by p.code),'[]')
      from k join products p on p.id = k.product_id where k.sent <> 0 or k."left" <> 0),
    'sales_count',(select count(*) from public.posted_sales where location_id = p_loc),
    'sales_total',(select coalesce(sum(total),0) from public.posted_sales where location_id = p_loc) - (select coalesce(sum(total),0) from returns where location_id = p_loc and status = 'posted'))
$function$
;

CREATE OR REPLACE FUNCTION public.app_day_sales(p_location text, p_date date)
 RETURNS TABLE(sale_id uuid, at timestamp with time zone, loc text, employee text, qty bigint, total numeric, items text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with r as (select (p_date::timestamp at time zone 'Africa/Cairo') as a,
                    ((p_date::timestamp at time zone 'Africa/Cairo') + interval '1 day') as b)
  select s.id, s.created_at, s.location_id, s.employee,
         coalesce(sum(si.qty),0)::bigint, s.total,
         string_agg(p.code||' '||p.name||coalesce(' '||p.size_label,'')||' ×'||si.qty, ' · ' order by p.code)
  from public.posted_sales s
  left join sale_items si on si.sale_id=s.id
  left join products p on p.id=si.product_id, r
  where s.created_at >= r.a and s.created_at < r.b
    and (select my_perm('rep')) >= 1 and s.location_id = any((select my_locs())::text[])
    and (p_location is null or s.location_id=p_location)
  group by s.id, s.created_at, s.location_id, s.employee, s.total
  order by s.created_at desc
$function$
;

CREATE OR REPLACE FUNCTION public.app_day_sales2(p_location text, p_date date)
 RETURNS TABLE(sale_id uuid, at timestamp with time zone, loc text, employee text, qty bigint, subtotal numeric, discount numeric, total numeric, items text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with r as (select (p_date::timestamp at time zone 'Africa/Cairo') as a,
                    ((p_date::timestamp at time zone 'Africa/Cairo') + interval '1 day') as b)
  select s.id, s.created_at, s.location_id, s.employee,
         coalesce(sum(si.qty),0)::bigint, coalesce(s.subtotal,s.total), coalesce(s.discount_amount,0), s.total,
         string_agg(p.code||' '||p.name||coalesce(' '||p.size_label,'')||' ×'||si.qty, ' · ' order by p.code)
  from public.posted_sales s left join sale_items si on si.sale_id=s.id left join products p on p.id=si.product_id, r
  where s.created_at >= r.a and s.created_at < r.b
    and (select my_perm('rep')) >= 1 and s.location_id = any((select my_locs())::text[])
    and (p_location is null or s.location_id=p_location)
  group by s.id, s.created_at, s.location_id, s.employee, s.subtotal, s.discount_amount, s.total
  order by s.created_at desc
$function$
;

CREATE OR REPLACE FUNCTION public.app_staff_report2(p_year integer, p_month integer)
 RETURNS TABLE(location_id text, employee text, day date, bills bigint, qty bigint, gross numeric, discount numeric, net numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with r as (select make_timestamptz(p_year,p_month,1,0,0,0,'Africa/Cairo') as a,
                    make_timestamptz(p_year,p_month,1,0,0,0,'Africa/Cairo') + interval '1 month' as b),
  s as (select sa.id, sa.location_id, coalesce(nullif(sa.employee,''),'بدون اسم') emp,
               (sa.created_at at time zone 'Africa/Cairo')::date d,
               coalesce(sa.subtotal, sa.total) gross, coalesce(sa.discount_amount,0) disc, sa.total net,
               (select coalesce(sum(si.qty),0) from sale_items si where si.sale_id=sa.id) q
        from public.posted_sales sa, r
        where sa.created_at >= r.a and sa.created_at < r.b
          and (select my_perm('rep')) >= 1 and sa.location_id = any((select my_locs())::text[]))
  select location_id, emp, d, count(*)::bigint, sum(q)::bigint,
         sum(gross)::numeric(12,2), sum(disc)::numeric(12,2), sum(net)::numeric(12,2)
  from s group by 1,2,3
$function$
;

CREATE OR REPLACE FUNCTION public._daily_sales(p_now timestamp with time zone DEFAULT now())
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t timestamp := p_now at time zone 'Africa/Cairo'; d date := (t - interval '6 hours')::date; h int; a timestamptz; b timestamptz; bd text; tot numeric; n int;
begin
  select case when value ~ '^([01]?[0-9]|2[0-3])$' then value::int end into h from app_settings where key = 'daily_sales_hour';
  h := coalesce(h, 23);
  if t < d + make_interval(hours => case when h < 6 then h + 24 else h end) then return false; end if;
  a := d::timestamp at time zone 'Africa/Cairo'; b := (d + 1)::timestamp at time zone 'Africa/Cairo';
  select string_agg(x.name||': '||round(x.v,2)||' ج.م ('||x.c||' فاتورة)', E'\n' order by x.sort), sum(x.v), sum(x.c) into bd, tot, n
    from (select l.name, l.sort, coalesce(sum(s.total),0) v, count(s.id) c from locations l
          left join public.posted_sales s on s.location_id = l.id and s.created_at >= a and s.created_at < b group by l.id, l.name, l.sort) x;
  insert into notifications(kind, topic, title, body, ref) values ('daily_sales','daily_sales',
    'مبيعات يوم '||to_char(d,'DD/MM')||': '||round(tot,2)||' ج.م ('||n||' فاتورة)', bd, md5('daily_sales'||d)::uuid)
    on conflict (ref) where kind = 'daily_sales' do nothing;
  return found;
end $function$
;

CREATE OR REPLACE FUNCTION public.app_discount_report(p_year integer, p_month integer)
 RETURNS TABLE(location_id text, bills bigint, gross numeric, discount numeric, net numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with r as (select make_timestamptz(p_year,p_month,1,0,0,0,'Africa/Cairo') as a,
                    make_timestamptz(p_year,p_month,1,0,0,0,'Africa/Cairo') + interval '1 month' as b)
  select s.location_id, count(*), coalesce(sum(coalesce(s.subtotal,s.total)),0)::numeric(12,2),
         coalesce(sum(s.discount_amount),0)::numeric(12,2), coalesce(sum(s.total),0)::numeric(12,2)
  from public.posted_sales s, r
  where s.created_at >= r.a and s.created_at < r.b and (select my_perm('rep')) >= 1 and s.location_id = any((select my_locs())::text[])
  group by 1
$function$
;

CREATE OR REPLACE FUNCTION public.app_month_report(p_year integer, p_month integer)
 RETURNS TABLE(location_id text, product_id uuid, sold_qty bigint, revenue numeric, balance integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with r as (select (make_timestamptz(p_year,p_month,1,0,0,0,'Africa/Cairo')) as a,
                    (make_timestamptz(p_year,p_month,1,0,0,0,'Africa/Cairo') + interval '1 month') as b),
  s as (select sa.location_id, si.product_id, sum(si.qty) q, sum(si.qty*si.price) v
        from public.posted_sales sa join sale_items si on si.sale_id=sa.id, r
        where sa.created_at >= r.a and sa.created_at < r.b
          and (select my_perm('rep')) >= 1 and sa.location_id = any((select my_locs())::text[])
        group by 1,2)
  select coalesce(s.location_id, st.location_id), coalesce(s.product_id, st.product_id),
         coalesce(s.q,0), coalesce(s.v,0), coalesce(st.qty,0)
  from s full join (select * from stock where (select my_perm('rep')) >= 1 and stock.location_id = any((select my_locs())::text[])) st
    on st.location_id=s.location_id and st.product_id=s.product_id
$function$
;

CREATE OR REPLACE FUNCTION public.app_staff_report(p_year integer, p_month integer)
 RETURNS TABLE(location_id text, employee text, day date, bills bigint, qty bigint, revenue numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with r as (select make_timestamptz(p_year,p_month,1,0,0,0,'Africa/Cairo') as a,
                    make_timestamptz(p_year,p_month,1,0,0,0,'Africa/Cairo') + interval '1 month' as b)
  select sa.location_id, coalesce(nullif(sa.employee,''),'بدون اسم'),
         (sa.created_at at time zone 'Africa/Cairo')::date,
         count(distinct sa.id), sum(si.qty), sum(si.qty*si.price)
  from public.posted_sales sa join sale_items si on si.sale_id=sa.id, r
  where sa.created_at >= r.a and sa.created_at < r.b
    and (select my_perm('rep')) >= 1 and sa.location_id = any((select my_locs())::text[])
  group by 1,2,3
$function$
;

CREATE OR REPLACE FUNCTION public.app_person_card(p_user uuid, p_year integer, p_month integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare d1 date; d2 date; a timestamptz; b timestamptz; t attendance; res jsonb;
begin
  if not can_person(p_user::text, 1) then raise exception 'غير مسموح'; end if;
  if p_year is null or p_month is null or p_year not between 2020 and 2100 or p_month not between 1 and 12 then raise exception 'الشهر غير صحيح'; end if;
  d1 := make_date(p_year, p_month, 1); d2 := (d1 + interval '1 month')::date;
  a := d1::timestamp at time zone 'Africa/Cairo'; b := d2::timestamp at time zone 'Africa/Cairo';
  t := _attend_now(p_user);
  res := jsonb_build_object('person', _person_json(p_user), 'today', jsonb_build_object('day', t.day, 'in_at', t.in_at, 'out_at', t.out_at));
  res := res || (select jsonb_build_object('days', coalesce(jsonb_agg(jsonb_build_object('day',day,'in_at',in_at,'out_at',out_at,'hours',h,'in_dist',in_dist,'out_dist',out_dist,'in_lat',in_lat,'in_lng',in_lng,'out_lat',out_lat,'out_lng',out_lng) order by day desc),'[]'::jsonb),
      'days_count', count(*), 'hours', coalesce(sum(h),0))
    from (select attendance.*, round((extract(epoch from out_at - in_at)/3600)::numeric,2) h from attendance where user_id = p_user and day >= d1 and day < d2) x);
  res := res || (with s as (select s.id, s.total, (s.created_at at time zone 'Africa/Cairo')::date d, (select coalesce(sum(qty),0) from sale_items where sale_id = s.id) q
      from public.posted_sales s where s.user_id = p_user and s.created_at >= a and s.created_at < b)
    select jsonb_build_object('sales', jsonb_build_object('count',(select count(*) from s),'items',(select coalesce(sum(q),0) from s),'total',(select coalesce(sum(total),0) from s),
        'returns',(select count(*) from returns r join public.posted_sales z on z.id = r.sale_id where z.user_id = p_user and r.status = 'posted' and r.created_at >= a and r.created_at < b)),
      'daily', coalesce((select jsonb_agg(jsonb_build_object('day',d,'count',c,'total',v) order by d) from (select d, count(*) c, sum(total) v from s group by d) g),'[]'::jsonb)));
  res := res || jsonb_build_object('withdrawals', coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'day',w.wdate,'note',w.note,'total',coalesce(w.total,0),
      'items',(select coalesce(jsonb_agg(jsonb_build_object('name',p.name||coalesce(' '||p.size_label,''),'qty',i.qty) order by p.code),'[]'::jsonb) from withdrawal_items i join products p on p.id = i.product_id where i.withdrawal_id = w.id))
      order by w.wdate desc, w.created_at desc) from withdrawals w where w.person_id = p_user and w.wdate >= d1 and w.wdate < d2),'[]'::jsonb));
  return res || (select jsonb_build_object('adjust', coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'amount',amount,'note',note,'day',day) order by day desc, created_at desc),'[]'::jsonb),
      'bonus', coalesce(sum(amount) filter (where kind = 'bonus'),0), 'deduct', coalesce(sum(amount) filter (where kind = 'deduct'),0))
    from staff_adjust where user_id = p_user and day >= d1 and day < d2);
end $function$
;

CREATE OR REPLACE FUNCTION public._tier(p_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with w as (select coalesce((select nullif(value,'')::int from app_settings where key = 'level_window_days'),180) d),
  s as (select round(coalesce((select sum(total) from orders where customer_id = p_id and status = 'delivered' and placed_at >= now() - make_interval(days => d)),0)
      + coalesce((select sum(points_earned) from public.posted_sales where customer_id = p_id and created_at >= now() - make_interval(days => d)),0),2) v from w),
  l as (select c.* from customer_levels c, s where min_total <= v order by min_total desc limit 1),
  p as (select least(greatest(coalesce((select discount_pct from l),0),0),1) own,
    coalesce((select buyer_pct from l), (select nullif(value,'')::numeric from app_settings where key = 'code_buyer_discount'), 0) buy,
    coalesce((select commission_pct from l), (select nullif(value,'')::numeric from app_settings where key = 'code_owner_commission'), 0) com)
  select jsonb_build_object('spent',v,'window',d,'window_days',d,
    'level',coalesce((select name from l),(select name from customer_levels order by min_total limit 1),'—'),'discount',own,'own_pct',own,
    'buyer_pct',least(greatest(buy,0),1),'commission_pct',least(greatest(com,0),1),
    'next',(select jsonb_build_object('name',name,'min_total',min_total,'left',min_total - v) from customer_levels where min_total > v order by min_total limit 1))
  from w, s, p
$function$
;

CREATE OR REPLACE FUNCTION public._disc_by(p_locs text[], p_a timestamp with time zone, p_b timestamp with time zone)
 RETURNS TABLE(location_id text, source text, disc_id uuid, percent numeric, note text, bills bigint, amount numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select s.location_id, x.src, d.id, d.percent, d.note, count(*), sum(x.v)
  from public.posted_sales s
  cross join lateral (select case when s.code is not null and s.disc_source is null and s.level_discount = 0 and s.code_discount = 0
    then greatest(s.discount_amount - round(coalesce(s.subtotal,0) * s.discount_pct / 100, 2), 0) else s.code_discount end cd) k
  cross join lateral (values ('manager',s.mgr_discount), ('level',s.level_discount), ('code',k.cd),
    ('manual',s.discount_amount - s.mgr_discount - s.level_discount - k.cd)) x(src, v)
  left join manager_discounts d on x.src = 'manager' and d.id = s.disc_id
  where s.location_id = any(p_locs) and s.created_at >= p_a and s.created_at < p_b and x.v <> 0
  group by 1,2,3,4,5
$function$
;

CREATE OR REPLACE FUNCTION public._disc_json(d manager_discounts)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object('id',d.id,'percent',d.percent,'locs',d.locs,
    'loc_names',(select coalesce(jsonb_agg(name order by sort, id),'[]') from locations where id = any(d.locs)),
    'users',(select coalesce(jsonb_agg(jsonb_build_object('user_id',u,'name',_person_json(u)->>'name') order by n),'[]') from unnest(d.users) with ordinality x(u,n)),
    'starts_at',d.starts_at,'ends_at',d.ends_at,'note',d.note,
    'state',case when d.stopped_at is not null then 'stopped' when d.ends_at <= now() then 'ended' when d.starts_at > now() then 'scheduled' else 'active' end,
    'created_by',d.created_name,'created_at',d.created_at,'stopped_at',d.stopped_at,'stopped_by',d.stopped_name,
    'can_stop',d.stopped_at is null and d.ends_at > now() and my_perm('disc') >= 2 and _disc_can(d.locs))
    || (select jsonb_build_object('bills',count(*),'amount',coalesce(sum(mgr_discount),0)) from public.posted_sales where disc_id = d.id and location_id = any(my_locs()))
$function$
;

CREATE OR REPLACE FUNCTION public._day_close(p_loc text, p_day date, p_names boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with r as (select p_day::timestamp at time zone 'Africa/Cairo' a, (p_day+1)::timestamp at time zone 'Africa/Cairo' b),
  s as (select x.*, coalesce(x.pay_method,'cash') pm from public.posted_sales x, r where x.location_id = p_loc and x.created_at >= a and x.created_at < b),
  i as (select p.id product_id, p.name, p.size_label size, p.code, coalesce(p.category,'') category, sum(si.qty) qty, sum(si.qty*si.price) total
    from s join sale_items si on si.sale_id = s.id join products p on p.id = si.product_id group by p.id),
  rt as (select x.total, coalesce(x.pay_method, z.pay_method, 'cash') pm from r, returns x left join public.posted_sales z on z.id = x.sale_id
    where x.status = 'posted' and coalesce(x.location_id, z.location_id) = p_loc and x.created_at >= a and x.created_at < b),
  e as (select * from expenses where location_id = p_loc and expense_date = p_day),
  -- الفاتورة المحذوفة حركة بيعها بتتمسح، فبنشيل حركات رجوعها كمان عشان الصافي يبقى صح
  m as (select x.*, x.created_at >= b later from r, movements x where x.location_id = p_loc and x.created_at >= a
    and not (x.kind = 'adjust' and x.ref is not null and x.ref in (select ref from movements where location_id = p_loc and kind = 'adjust' and note = 'حذف فاتورة' and created_at >= a))),
  k as (select product_id, coalesce(sum(qty) filter (where kind in ('receive','issue_in')),0) received, -coalesce(sum(qty) filter (where kind = 'issue_out'),0) issued,
      -coalesce(sum(qty) filter (where kind = 'sale'),0) sold, coalesce(sum(qty) filter (where kind = 'return'),0) returned,
      -coalesce(sum(qty) filter (where kind = 'withdrawal'),0) withdrawn, -coalesce(sum(qty) filter (where kind = 'gift'),0) gifted, coalesce(sum(qty) filter (where kind in ('adjust','web_order')),0) adjusted, sum(qty) net
    from m where not later group by 1),
  t as (select coalesce(sum(total) filter (where pm = 'cash'),0) cash, coalesce(sum(total) filter (where pm = 'instapay'),0) insta,
      coalesce(sum(total) filter (where pm = 'vodafone'),0) voda, coalesce(sum(discount_amount),0) disc, count(*) n from s),
  rs as (select count(*) "count", coalesce(sum(total),0) total, coalesce(sum(total) filter (where pm = 'cash'),0) cash from rt),
  es as (select coalesce(sum(amount),0) v from e)
  select jsonb_build_object('location_id',p_loc,'day',p_day,'bills',t.n,
    'sold',(select coalesce(jsonb_agg(to_jsonb(i) order by qty desc, code),'[]') from i),
    'by_category',(select coalesce(jsonb_agg(to_jsonb(g) order by total desc),'[]') from (select category, sum(qty) qty, sum(total) total from i group by 1) g),
    'pay',jsonb_build_object('cash',t.cash,'instapay',t.insta,'vodafone',t.voda),'discount',t.disc,
    'discount_by',(select coalesce(jsonb_agg(to_jsonb(y) - 'location_id' order by y.amount desc),'[]') from r, _disc_by(array[p_loc], r.a, r.b) y),
    'returns',to_jsonb(rs),'expenses_total',es.v,'expected_cash',t.cash - rs.cash - es.v,
    'expenses',(select coalesce(jsonb_agg(jsonb_build_object('at',created_at,'tag',coalesce(tag,nullif(kind,'expense')),'details',details,'amount',amount,
      'by',case when p_names or user_id = auth.uid() then recorded_by end) order by created_at),'[]') from e),
    'stock',(select coalesce(jsonb_agg(to_jsonb(k) || jsonb_build_object('name',p.name,'size',p.size_label,'code',p.code,
        'balance',coalesce(st.qty,0) - coalesce((select sum(qty) from m where later and m.product_id = k.product_id),0)) order by p.code),'[]')
      from k join products p on p.id = k.product_id left join stock st on st.location_id = p_loc and st.product_id = k.product_id),
    'moves',(select coalesce(jsonb_agg(jsonb_build_object('at',m.created_at,'kind',m.kind,'name',p.name,'size',p.size_label,'delta',m.qty,
        'by',case when p_names or m.user_id = auth.uid() then coalesce(m.employee, nullif(trim(f.full_name),''), f.username) end) order by m.created_at, m.id),'[]')
      from m join products p on p.id = m.product_id left join profiles f on f.user_id = m.user_id where not later),
    'withdrawals_total',(select coalesce(sum(coalesce(w.total, (select sum(wi.qty*coalesce(wi.price,p.price,0)) from withdrawal_items wi join products p on p.id = wi.product_id where wi.withdrawal_id = w.id))),0)
      from withdrawals w where w.location_id = p_loc and w.wdate = p_day))
  from t, rs, es
$function$
;

CREATE OR REPLACE FUNCTION public.app_my_close(p_from date, p_to date DEFAULT NULL::date, p_user uuid DEFAULT NULL::uuid, p_location text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare boss boolean := coalesce(my_role() = 'manager', false); f date := coalesce(p_from, _cairo_today()); t date := coalesce(p_to, p_from, _cairo_today()); who uuid; a timestamptz; b timestamptz;
begin
  if my_role() is null or (not boss and p_user is distinct from null and p_user <> auth.uid()) then raise exception 'غير مسموح'; end if;
  who := case when boss then p_user else auth.uid() end;
  if t < f then raise exception 'نهاية المدة لازم تكون بعد بدايتها'; end if;
  if t - f > 91 then raise exception 'أقصى مدة 92 يوم'; end if;
  a := f::timestamp at time zone 'Africa/Cairo'; b := (t+1)::timestamp at time zone 'Africa/Cairo';
  return (with s as (select x.*, coalesce(x.pay_method,'cash') pm from public.posted_sales x where x.created_at >= a and x.created_at < b
      and (who is null or x.user_id = who) and (p_location is null or x.location_id = p_location)),
    rt as (select x.total, coalesce(x.pay_method, z.pay_method, 'cash') pm from returns x left join public.posted_sales z on z.id = x.sale_id
      where x.status = 'posted' and x.created_at >= a and x.created_at < b and (who is null or coalesce(x.user_id, z.user_id) = who)
        and (p_location is null or coalesce(x.location_id, z.location_id) = p_location)),
    t1 as (select count(*) n, coalesce(sum(total) filter (where pm = 'cash'),0) cash, coalesce(sum(total) filter (where pm <> 'cash'),0) oth, coalesce(sum(discount_amount),0) disc from s),
    r1 as (select count(*) n, coalesce(sum(total),0) total, coalesce(sum(total) filter (where pm = 'cash'),0) cash from rt),
    e1 as (select coalesce(sum(amount),0) v from expenses where expense_date between f and t and (who is null or user_id = who) and (p_location is null or location_id = p_location)),
    si as (select s.id, s.customer_id, i.product_id, i.qty, i.price from s join sale_items i on i.sale_id = s.id)
    select jsonb_build_object('from',f,'to',t,'total',t1.cash + t1.oth - r1.total,'cash',t1.cash - r1.cash,'other',t1.oth - (r1.total - r1.cash),'count',t1.n,'discount',t1.disc,
      'returns',jsonb_build_object('count',r1.n,'total',r1.total,'cash',r1.cash),'expenses',e1.v,'cash_due',t1.cash - r1.cash - e1.v,
      'bills',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'created_at',s.created_at,'total',s.total,'pay_method',s.pm,'location_name',l.name,'employee',s.employee,'cust_name',c.name,
          'items_count',(select coalesce(sum(qty),0) from sale_items where sale_id = s.id),'gifts_count',(select coalesce(sum(qty),0) from sale_gifts where sale_id = s.id)) order by s.created_at desc, s.id),'[]')
        from s join locations l on l.id = s.location_id left join customers c on c.user_id = s.customer_id),
      'customers',(select coalesce(jsonb_agg(jsonb_build_object('customer_id',c.user_id,'name',c.name,'phone',c.phone,'bills',x.n,'total',x.v) order by x.v desc, c.name),'[]')
        from (select customer_id, count(*) n, sum(total) v from s where customer_id is not null group by 1) x join customers c on c.user_id = x.customer_id),
      'products',(select coalesce(jsonb_agg(jsonb_build_object('product_id',p.id,'name',p.name,'size_label',p.size_label,'image',p.image,'qty',x.q,'total',x.v) order by x.q desc, p.code),'[]')
        from (select product_id, sum(qty) q, sum(qty*price) v from si group by 1) x join products p on p.id = x.product_id),
      'gifts',(select coalesce(jsonb_agg(jsonb_build_object('product_id',x.product_id,'name',x.nm,'qty',x.q) order by x.q desc, x.nm),'[]')
        from (select g.product_id, max(g.name) nm, sum(g.qty) q from s join sale_gifts g on g.sale_id = s.id group by 1) x))
    from t1, r1, e1);
end $function$
;

CREATE OR REPLACE FUNCTION public._person_json(p_user uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object('user_id',p.user_id,'username',p.username,'employee_code',p.employee_code,'name',coalesce(nullif(trim(p.full_name),''),
      (select s.name from staff s where s.user_id = p.user_id and s.active order by s.created_at limit 1), p.username),
    'phone',p.phone,'phone_contact',p.contact_phone,'email',p.email,'photo',p.photo,'role',p.role,'job',p.job,'job_name',j.name,
    'location_id',p.location_id,'locs',coalesce(to_jsonb(p.locs),'[]'::jsonb),'perms_custom',p.perms is not null,'perms',_perms(p.user_id),'active',p.active)
    || case when p_user = auth.uid() or my_role() = 'manager' then (select jsonb_build_object('birth_date',max(v.birth_date),'address',max(v.address)) from profile_private v where v.user_id = p_user) else '{}' end
  from profiles p left join jobs j on j.key = p.job where p.user_id = p_user
$function$
;

CREATE OR REPLACE FUNCTION public._pay_set_json(s staff_pay)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select case when s.user_id is not null then jsonb_build_object('month',s.month,'base',s.base,'pay_mode',s.pay_mode,'daily_rate',s.daily_rate,'sale_pct',s.sale_pct,'shift_start',to_char(s.shift_start,'HH24:MI'),
    'grace_min',s.grace_min,'off_days',to_jsonb(s.off_days),'absence_amount',s.absence_amount,'late_amount',s.late_amount,'track_from',s.track_from) end
$function$
;

CREATE OR REPLACE FUNCTION public.app_pay_set(p_user uuid, p_month date, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare m date := date_trunc('month', p_month)::date; n staff_pay; k text; v jsonb; x numeric; top numeric; s text;
begin
  perform _pay_boss(p_user);
  if m is null or m < '2020-01-01' or m > _cairo_today() + 366 then raise exception 'الشهر غير صحيح'; end if;
  if p is null or jsonb_typeof(p) <> 'object' or p = '{}' then raise exception 'الإعدادات غير صحيحة'; end if;
  perform _pay_lock(p_user);
  if exists(select 1 from staff_pay_months where user_id = p_user and month = m) then raise exception 'مرتب الشهر ده معتمد، افتحه الأول'; end if;
  n := _pay_eff(p_user, m);
  if n.user_id is null then
    n.pay_mode := 'monthly'; n.daily_rate := 0; n.base := 0; n.sale_pct := 0; n.grace_min := 15; n.off_days := '{}'; n.absence_amount := 0; n.late_amount := 0; n.track_from := _cairo_today();
  end if;
  for k, v in select * from jsonb_each(p) loop
    if k = 'pay_mode' then
      if jsonb_typeof(v) <> 'string' or p->>k not in ('monthly','daily') then raise exception 'نوع الأجر غير صحيح'; end if;
      n.pay_mode := p->>k;
    elsif k in ('daily_rate','base','sale_pct','absence_amount','late_amount','grace_min') then
      if jsonb_typeof(v) <> 'number' then raise exception 'قيمة غير صحيحة: %', k; end if;
      x := v::numeric; top := case k when 'sale_pct' then 100 when 'grace_min' then 240 else 10000000 end;
      if x < 0 or x > top or x <> round(x, case k when 'grace_min' then 0 else 2 end) then raise exception 'قيمة غير صحيحة: %', k; end if;
      case k when 'daily_rate' then n.daily_rate := x; when 'base' then n.base := x; when 'sale_pct' then n.sale_pct := x; when 'absence_amount' then n.absence_amount := x;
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
  insert into staff_pay(user_id,month,base,sale_pct,shift_start,grace_min,off_days,absence_amount,late_amount,track_from,updated_by,updated_at,pay_mode,daily_rate) values (p_user, m, n.base, n.sale_pct, n.shift_start, n.grace_min, n.off_days, n.absence_amount, n.late_amount, n.track_from, auth.uid(), now(), n.pay_mode,n.daily_rate)
    on conflict (user_id, month) do update set base = excluded.base, pay_mode=excluded.pay_mode,daily_rate=excluded.daily_rate, sale_pct = excluded.sale_pct, shift_start = excluded.shift_start, grace_min = excluded.grace_min, off_days = excluded.off_days,
      absence_amount = excluded.absence_amount, late_amount = excluded.late_amount, track_from = excluded.track_from, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  return app_pay_get(p_user);
end $function$
;

CREATE OR REPLACE FUNCTION public._sale_points_sync(p_sale uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s sales; ret numeric; pts numeric; cb numeric; dp numeric; dc numeric; bal numeric;
begin
  select * into s from sales where id = p_sale for update;
  if not found or s.customer_id is null then return; end if;
  select coalesce(sum(coalesce((select sum(qty*price) from return_items where return_id = returns.id),total)),0) into ret from returns where sale_id = p_sale and status = 'posted';
  -- المرتجع متسجل بالسعر قبل الخصم، فبناخد نصيبه من اللي اتدفع فعلًا
  if coalesce(s.subtotal,0) > 0 then ret := ret * coalesce(s.total,0) / s.subtotal; end if;
  pts := greatest(round(coalesce(s.total,0) - ret, 2), 0);
  if s.voided_at is not null then pts := 0; end if;
  cb := round(pts * coalesce(s.cashback_rate,0), 2);
  dp := pts - s.points_earned; dc := cb - s.cashback_earned;
  if dp = 0 and dc = 0 then return; end if;
  update customers set points_lifetime = greatest(points_lifetime + dp, 0),
    cashback_balance = greatest(cashback_balance + dc, 0), updated_at = now()
    where user_id = s.customer_id returning cashback_balance into bal;
  insert into cashback_ledger(customer_id, sale_id, kind, amount, points, balance_after, note)
  values (s.customer_id, p_sale, case when dp >= 0 then 'earn' else 'reverse' end, dc, dp, coalesce(bal,0),
    case when dp >= 0 then 'فاتورة كاشير ' else 'تعديل أو مرتجع فاتورة كاشير ' end || upper(right(p_sale::text,6)));
  update sales set points_earned = pts, cashback_earned = cb where id = p_sale;
end $function$
;

CREATE OR REPLACE FUNCTION public.app_sale_update(p_sale uuid, p_local text, p_employee text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare ts timestamptz; loc text;
begin
  perform need('rep',2);
  select location_id into loc from sales where id=p_sale for update;
  if loc is null then raise exception 'الفاتورة مش موجودة'; end if;
  perform need_loc(loc);
  if exists(select 1 from sales where id=p_sale and voided_at is not null) then raise exception 'الفاتورة ملغاة'; end if;
  if exists(select 1 from returns where sale_id=p_sale and status='posted') then raise exception 'الفاتورة عليها مرتجع؛ استخدم الإلغاء بدل تعديل الأصناف'; end if;
  if p_local is not null and trim(p_local)<>'' then
    ts := (trim(p_local)::timestamp) at time zone 'Africa/Cairo';
    update sales set created_at=ts where id=p_sale;
    update movements set created_at=ts where ref=p_sale and kind in ('sale','gift');
  end if;
  if p_employee is not null then
    update sales set employee=nullif(trim(p_employee),'') where id=p_sale;
    update movements set employee=nullif(trim(p_employee),'') where ref=p_sale and kind in ('sale','gift');
  end if;
  perform _notify_sale_edit(p_sale, loc);
end $function$
;


CREATE OR REPLACE FUNCTION public.app_sale_item_set(p_sale uuid, p_product uuid, p_new_product uuid, p_qty integer, p_price numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare loc text;
begin
  perform need('rep',2);
  select location_id into loc from sales where id=p_sale for update;
  if loc is null then raise exception 'الفاتورة مش موجودة'; end if;
  perform need_loc(loc);
  if exists(select 1 from sales where id=p_sale and voided_at is not null) then raise exception 'الفاتورة ملغاة'; end if;
  if exists(select 1 from returns where sale_id=p_sale and status='posted') then raise exception 'الفاتورة عليها مرتجع؛ استخدم الإلغاء بدل تعديل الأصناف'; end if;
  perform _sale_item_edit(p_sale, loc, p_product, p_new_product, p_qty, p_price);
  update sales set total=(select coalesce(sum(qty*price),0) from sale_items where sale_id=p_sale) where id=p_sale;
  perform _notify_sale_edit(p_sale, loc);
end $function$
;


CREATE OR REPLACE FUNCTION public.app_sale_item_set_disc(p_sale uuid, p_product uuid, p_new_product uuid, p_qty integer, p_price numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s sales; sub numeric; dn numeric; k numeric;
begin
  perform need('rep',2);
  select * into s from sales where id=p_sale for update;
  if not found then raise exception 'الفاتورة مش موجودة'; end if;
  perform need_loc(s.location_id);
  if exists(select 1 from sales where id=p_sale and voided_at is not null) then raise exception 'الفاتورة ملغاة'; end if;
  if exists(select 1 from returns where sale_id=p_sale and status='posted') then raise exception 'الفاتورة عليها مرتجع؛ استخدم الإلغاء بدل تعديل الأصناف'; end if;
  perform _sale_item_edit(p_sale, s.location_id, p_product, p_new_product, p_qty, p_price);
  select coalesce(sum(qty*price),0) into sub from sale_items where sale_id=p_sale;
  dn := case when s.disc_source = 'manual_amount' then least(s.discount_amount, sub) else round(sub*coalesce(s.discount_pct,0)/100.0,2) end;
  -- أجزاء الخصم بتتعدل بنفس نسبتها، عشان مصدر الخصم في التقفيلة يفضل مجموعه مظبوط
  k := case when s.discount_amount > 0 then dn / s.discount_amount else 0 end;
  update sales set subtotal=sub, discount_amount=dn, total=sub-dn,
    mgr_discount = case when disc_source = 'manager' then dn else 0 end,
    level_discount = case when disc_source = 'level' then dn when disc_source is null then least(round(level_discount*k,2),dn) else 0 end,
    code_discount = case when disc_source = 'code' then dn when disc_source is null then least(round(code_discount*k,2),dn) else 0 end
    where id=p_sale;
  perform _notify_sale_edit(p_sale, s.location_id);
end $function$
;


CREATE OR REPLACE FUNCTION public.app_return_add(p_sale uuid, p_items jsonb, p_note text DEFAULT NULL::text, p_request uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare ret uuid := gen_random_uuid(); it jsonb; q int; pid uuid; pr numeric; loc text; pm text; tot numeric := 0;
  sold int; already int; per text; comp record;
begin
  perform need('move_ret',2);
  select location_id, coalesce(pay_method,'cash') into loc, pm from sales where id = p_sale for update;
  if loc is null then raise exception 'الفاتورة مش موجودة'; end if;
  perform need_loc(loc);
  if exists(select 1 from sales where id=p_sale and voided_at is not null) then raise exception 'الفاتورة ملغاة'; end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'اختار الأصناف المرتجعة'; end if;
  per := my_name();
  if p_request is not null then
    perform pg_advisory_xact_lock(hashtext(p_request::text));
    select id into ret from returns where request_id = p_request;
    if found then return ret; end if;
    ret := gen_random_uuid();
  end if;
  insert into returns(id,sale_id,location_id,pay_method,total,note,user_id,employee,status,request_id)
  values (ret,p_sale,loc,pm,0,nullif(trim(coalesce(p_note,'')),''),auth.uid(),per,'posted',p_request);
  for it in select * from jsonb_array_elements(p_items) loop
    pid := (it->>'product_id')::uuid;
    q := (it->>'qty')::int;
    if q is null or q <= 0 then raise exception 'كمية غير صحيحة'; end if;
    select qty, price into sold, pr from sale_items where sale_id = p_sale and product_id = pid;
    if sold is null then raise exception 'الصنف مش في الفاتورة'; end if;
    select coalesce(sum(ri.qty),0) into already from return_items ri join returns r on r.id = ri.return_id
      where r.sale_id = p_sale and r.status = 'posted' and ri.product_id = pid;
    if q > sold - already then raise exception 'المرتجع أكبر من الكمية اللي اتباعت'; end if;
    insert into return_items(return_id,product_id,qty,price) values (ret,pid,q,pr)
      on conflict (return_id,product_id) do update set qty = return_items.qty + excluded.qty;
    if exists(select 1 from bundles where product_id = pid) then
      for comp in select product_id, qty from _sale_parts(p_sale, pid) loop
        perform _move(loc, comp.product_id, q*comp.qty, 'return', ret, 'مرتجع عرض', false, per);
      end loop;
    else
      perform _move(loc,pid,q,'return',ret,coalesce(nullif(trim(coalesce(p_note,'')),''),'مرتجع'),false,per);
    end if;
    tot := tot + q*coalesce(pr,0);
  end loop;
  tot := _return_due(p_sale); update returns set total = tot where id = ret;
  perform _notify('return','مرتجع', per || ' سجل مرتجع بقيمة ' || round(tot,2) || ' ج.م (' || pm || ')', ret, loc, per);
  return ret;
end $function$
;


CREATE OR REPLACE FUNCTION public.app_return_quote(p_sale uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 VOLATILE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare l text;
begin
  perform need('move_ret',1);
  select location_id into l from sales where id = p_sale for update;
  if not found then raise exception 'الفاتورة مش موجودة'; end if;
  perform need_loc(l);
  if exists(select 1 from sales where id=p_sale and voided_at is not null) then raise exception 'الفاتورة ملغاة'; end if;
  return _return_base(p_sale) || jsonb_build_object('gifts', _sale_gifts_json(p_sale));
end $function$
;


CREATE OR REPLACE FUNCTION public.app_return_cancel(p_return uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r returns; it record;
begin
  perform need('review',2);
  perform 1 from sales where id=(select sale_id from returns where id=p_return) for update;
  select * into r from returns where id = p_return for update;
  if not found then raise exception 'المرتجع مش موجود'; end if;
  perform need_loc(r.location_id);
  if exists(select 1 from sales where id=r.sale_id and voided_at is not null) then raise exception 'الفاتورة ملغاة'; end if;
  if r.status <> 'posted' then raise exception 'المرتجع ملغي بالفعل'; end if;
  if not _undo_moves(p_return, 'إلغاء مرتجع', false) then
    for it in select x.product_id, x.qty * ri.qty q from return_items ri, _sale_parts(r.sale_id, ri.product_id) x where ri.return_id = p_return loop
      perform _move(r.location_id, it.product_id, -it.q, 'adjust', p_return, 'إلغاء مرتجع', false, null);
    end loop;
  end if;
  update returns set status = 'canceled' where id = p_return;
  perform _notify('return_canceled','إلغاء مرتجع','اتلغى مرتجع بقيمة ' || round(coalesce(r.total,0),2), p_return, r.location_id, null);
end $function$
;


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
    if not ((cu and s.customer_id is not null) or (can_loc(s.location_id) and greatest(my_perm('sell'),my_perm('move_ret'),my_perm('review'),my_perm('rep'),my_perm('log')) >= 1)) then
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
      'cust_code',(select code from customers where user_id=s.customer_id),'cust_phone',coalesce((select phone from customers where user_id=s.customer_id),(select phone from orders where sale_id=s.id limit 1)),
      'cust_name',coalesce((select name from customers where user_id = s.customer_id),(select name from orders where sale_id = s.id limit 1)));
  elsif p_kind = 'order' then
    select * into o from orders where id = p_id;
    if not found then raise exception 'الطلب مش موجود'; end if;
    if not (my_perm('ord') >= 1 or (cu and o.customer_id is not null)) then raise exception 'غير مسموح'; end if;
    select coalesce(sum(total),0), count(*) into back, rn from returns where sale_id = o.sale_id and status = 'posted';
    return jsonb_build_object('kind','order','id',o.id,'no',o.order_no::text,'at',o.placed_at,'location_id',null,'place','الموقع',
      'pay_method',coalesce((select pay_method from sales where id = o.sale_id),'cash'),
      'items',(select coalesce(jsonb_agg(jsonb_build_object('product_id',i.product_id,'name',i.name,'size_label',i.size_label,'image',p.image,'qty',i.qty,'price',i.unit_price,'total',i.line_total) order by i.code),'[]')
        from order_items i left join products p on p.id = i.product_id where i.order_id = o.id),
      'gifts',case when o.gift_product_id is not null or o.gift_name is not null then jsonb_build_array(jsonb_build_object('product_id',o.gift_product_id,'name',coalesce(o.gift_name,(select name from products where id = o.gift_product_id)),'qty',1)) else '[]' end,
      'subtotal',o.subtotal,'discount',o.discount,'disc_source',case when o.discount > 0 then 'code' end,'disc_percent',0,'cashback_used',o.cashback_used,'shipping',o.shipping,'total',o.total,
      'returned',back,'returns',rn,'status',o.status,'employee',(select employee from sales where id=o.sale_id),'seller_code',(select seller_code from sales where id=o.sale_id),'cust_phone',o.phone,'cust_code',(select code from customers where user_id=o.customer_id),'disc_by',null,'cust_name',o.name);
  end if;
  raise exception 'نوع الفاتورة غير صحيح';
end $function$
;

CREATE OR REPLACE FUNCTION public._sale_reply(p_sale uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s sales; c customers; reg boolean; tok text; r jsonb := '{}';
begin
  select * into s from sales where id = p_sale;
  select * into c from customers where user_id = s.customer_id;
  if found then
    reg := exists(select 1 from auth.users where id = c.user_id);
    if not reg then
      select token into tok from customer_links where customer_id = c.user_id and used_at is null and expires_at > now() + interval '7 days' order by created_at desc limit 1;
      if tok is null then
        tok := replace(gen_random_uuid()::text,'-','');
        insert into customer_links(token, customer_id) values (tok, c.user_id);
      end if;
    end if;
    r := jsonb_build_object('name',c.name,'phone',c.phone,'registered',reg,'token',tok,'earned_points',s.points_earned,'earned_cashback',s.cashback_earned,
      'points',c.points_lifetime,'cashback',c.cashback_balance);
  end if;
  return r || jsonb_build_object('sale_id',s.id,'employee',s.employee,'seller_code',s.seller_code,'channel',s.channel,'customer_code',c.code,'subtotal',s.subtotal,'discount',s.discount_amount,'total',s.total,'level_discount',s.level_discount,'code_discount',s.code_discount,
    'own_code',coalesce(upper(c.code) = s.code, false),'mgr_discount',s.mgr_discount,'manual_discount',s.discount_amount - s.mgr_discount - s.level_discount - s.code_discount,
    'disc_source',s.disc_source,'disc_percent',s.discount_pct,'disc_id',s.disc_id,'disc_note',(select note from manager_discounts where id = s.disc_id),
    'gifts',_sale_gifts_json(s.id));
end $function$
;

create or replace view public.site_products as  SELECT id,
    case when p.site_visible then p.code end as code,
    site_sku,
    case when p.site_visible then p.name end as name,
    case when p.site_visible then p.size_label end as size_label,
    case when p.site_visible then p.category end as category,
    (case when p.site_visible then p.price end)::numeric(10,2) as price,
    case when p.site_visible then p.image end as image,
    (p.active and p.site_visible) as active,
        CASE
            WHEN NOT COALESCE(active, false) or not p.site_visible THEN false
            WHEN (EXISTS ( SELECT 1
               FROM bundles b
              WHERE b.product_id = p.id)) THEN COALESCE(( SELECT bool_and(COALESCE(st.qty, 0) >= bi.qty) AS bool_and
               FROM bundle_items bi
                 LEFT JOIN stock st ON st.product_id = bi.product_id AND st.location_id = 'main'::text
              WHERE bi.bundle_id = p.id), false)
            ELSE COALESCE(( SELECT s.qty
               FROM stock s
              WHERE s.product_id = p.id AND s.location_id = 'main'::text), 0) > 0
        END AS in_stock
   FROM products p WHERE p.site_visible OR p.site_sku IS NOT NULL;

CREATE OR REPLACE FUNCTION public.site_guard_order_item_price()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p record;
begin
  if exists(select 1 from products where id=new.product_id and (not site_visible or not active)) then raise exception 'المنتج غير متاح على الموقع'; end if;
  select name, price into p from products where id = new.product_id;
  if p is null then
    return new;
  end if;
  if p.price is null or p.price <= 0 then
    raise exception 'المنتج «%» من غير سعر معتمد، مش ممكن يتباع.', p.name using errcode = 'P0001';
  end if;
  return new;
end $function$
;

-- All invoice evidence is retained. Reverse net movements across sale + returns in one pass.
create or replace function public.app_sale_void(p_sale uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare s sales; x record; nt text := left(trim(coalesce(p_reason,'')),500); own uuid;
begin
  perform need('rep',3);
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
  update orders set status='cancelled',cancelled_at=now(),cancelled_by=auth.uid(),note=coalesce(note,'')||' · إلغاء فاتورة الكاشير: '||nt where sale_id=p_sale and status<>'cancelled';
  perform _notify('sale_edit','إلغاء فاتورة',my_name()||' ألغى فاتورة '||upper(right(p_sale::text,6))||' · '||nt,p_sale,s.location_id,my_name());
  return jsonb_build_object('id',p_sale,'voided',true);
end $$;

-- Backward-compatible old clients now cancel safely, never DELETE linked financial records.
create or replace function public.app_sale_delete(p_sale uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
begin perform app_sale_void(p_sale,'إلغاء من شاشة الفاتورة'); end $$;

create or replace function public.pos_sale_identity() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  select employee_code into new.seller_code from profiles where user_id=new.user_id;
  return new;
end $$;
drop trigger if exists pos_sale_identity on public.sales;
create trigger pos_sale_identity before insert on public.sales for each row execute function public.pos_sale_identity();

create or replace function public.app_sell_pay_v7(p_location text,p_items jsonb,p_request uuid,p_expected numeric,
 p_discount_pct numeric default 0,p_pay_method text default 'cash',p_code text default null,p_customer uuid default null,
 p_cust_name text default null,p_cust_phone text default null,p_discount_amt numeric default 0,p_gifts jsonb default null,p_channel text default 'branch') returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare r jsonb; existing sales;
begin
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
end $$;

create or replace function public.app_advance_add(p_user uuid,p_day date,p_amount numeric,p_note text,p_request uuid) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare r staff_advances; m date := date_trunc('month',p_day)::date;
begin
  perform _pay_boss(p_user); perform _pay_lock(p_user);
  if p_request is null then raise exception 'رقم العملية ناقص'; end if;
  select * into r from staff_advances where request_id=p_request;
  if found then
    if r.user_id<>p_user then raise exception 'رقم العملية مستخدم'; end if; return r.id;
  end if;
  if p_day is null or p_day>_cairo_today() or p_day<'2020-01-01' then raise exception 'تاريخ السلفة غير صحيح'; end if;
  if p_amount is null or p_amount<=0 or p_amount>1e7 or p_amount<>round(p_amount,2) then raise exception 'قيمة السلفة غير صحيحة'; end if;
  if length(trim(coalesce(p_note,'')))<2 then raise exception 'اكتب بيان السلفة'; end if;
  if exists(select 1 from staff_pay_months where user_id=p_user and month=m) then raise exception 'مرتب الشهر معتمد؛ افتحه قبل تسجيل السلفة'; end if;
  insert into staff_advances(user_id,day,amount,note,request_id,created_by) values(p_user,p_day,p_amount,left(trim(p_note),500),p_request,auth.uid()) returning * into r;
  return r.id;
end $$;
create or replace function public.app_advance_cancel(p_id uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare r staff_advances;
begin
  if my_role() is distinct from 'manager' then raise exception 'غير مسموح'; end if;
  select * into r from staff_advances where id=p_id;
  if not found then raise exception 'السلفة مش موجودة'; end if;
  perform _pay_lock(r.user_id);
  if exists(select 1 from staff_pay_months where user_id=r.user_id and month=date_trunc('month',r.day)::date) then raise exception 'مرتب الشهر معتمد'; end if;
  update staff_advances set canceled_at=now(),canceled_by=auth.uid() where id=p_id and canceled_at is null;
end $$;

create or replace function public.pos_attendance_audit() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  insert into attendance_audit(user_id,day,action,before_data,after_data,actor)
  values(coalesce(new.user_id,old.user_id),coalesce(new.day,old.day),tg_op,
    case when tg_op<>'INSERT' then to_jsonb(old) end,case when tg_op<>'DELETE' then to_jsonb(new) end,auth.uid());
  return coalesce(new,old);
end $$;
drop trigger if exists pos_attendance_audit on public.attendance;
create trigger pos_attendance_audit after insert or update or delete on public.attendance for each row execute function public.pos_attendance_audit();

create or replace function public.app_inventory_suppliers() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if greatest(my_perm('stock'),my_perm('all'),my_perm('prod'),my_perm('sup'))<1 then raise exception 'غير مسموح'; end if;
  return jsonb_build_object('suppliers',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by name),'[]') from suppliers),
    'items',(select coalesce(jsonb_agg(jsonb_build_object('supplier_id',supplier_id,'product_id',product_id)),'[]') from supplier_items));
end $$;

create or replace function public.app_product_create(p jsonb,p_location text default null,p_qty integer default null,p_supplier uuid default null) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare id uuid := gen_random_uuid(); pr numeric := (p->>'price')::numeric;
begin
  perform need('prod',2);
  if length(trim(coalesce(p->>'name','')))<2 or trim(coalesce(p->>'code',''))='' then raise exception 'اكتب الاسم والكود'; end if;
  if pr is null or pr<0 or pr>=1e9 or pr<>round(pr,2) then raise exception 'السعر غير صحيح'; end if;
  if p_qty is not null and p_qty<0 then raise exception 'الرصيد غير صحيح'; end if;
  insert into products(id,code,name,size_label,category,price,image,description,active,site_visible)
  values(id,trim(p->>'code'),trim(p->>'name'),p->>'size_label',p->>'category',pr,nullif(p->>'image',''),p->>'description',true,false);
  if p_supplier is not null then insert into supplier_items(supplier_id,product_id) values(p_supplier,id); end if;
  if p_qty is not null then
    perform need('all',2); perform need_loc(p_location);
    perform _move(p_location,id,p_qty,'adjust',id,'رصيد افتتاحي لصنف كاشير',false,my_name());
  end if;
  return id;
end $$;
create or replace function public.app_product_visibility(p_id uuid,p_visible boolean,p_image text default null,p_description text default null) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  perform need('prod',2);
  if p_visible is null then raise exception 'حدد ظهور المنتج'; end if;
  update products set site_visible=p_visible,image=nullif(p_image,''),description=p_description where id=p_id;
  if not found then raise exception 'الصنف مش موجود'; end if;
end $$;

-- New internal functions are never executable by API callers.
revoke all on function public.pos_sale_identity(),public.pos_attendance_audit() from public,anon,authenticated;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in ('app_sale_void','app_sell_pay_v7','app_advance_add','app_advance_cancel','app_inventory_suppliers','app_product_create','app_product_visibility') loop
    execute format('revoke all on function %s from public,anon',f);
    execute format('grant execute on function %s to authenticated',f);
  end loop;
end $$;

-- Atomic multi-employee commission edit: no half-saved batch.
create or replace function public.app_pay_bonus_set(p_users uuid[],p_month date,p_pct numeric) returns void
language plpgsql security definer set search_path to 'public' as $$
declare u uuid;
begin
  if my_role() is distinct from 'manager' then raise exception 'غير مسموح'; end if;
  if p_users is null or cardinality(p_users)=0 or cardinality(p_users)>500 then raise exception 'اختار الموظفين'; end if;
  if p_pct is null or p_pct<0 or p_pct>100 or p_pct<>round(p_pct,2) then raise exception 'النسبة غير صحيحة'; end if;
  for u in select distinct x from unnest(p_users) x order by 1 loop
    if (_pay_eff(u,date_trunc('month',p_month)::date)).user_id is null then raise exception 'حدد الأساسي للموظف الأول'; end if;
    perform app_pay_set(u,p_month,jsonb_build_object('sale_pct',p_pct));
  end loop;
end $$;
revoke all on function public.app_pay_bonus_set(uuid[],date,numeric) from public,anon;
grant execute on function public.app_pay_bonus_set(uuid[],date,numeric) to authenticated;

-- Authenticated shoppers cannot query POS-only product details through the base Data API.
drop policy if exists pos_product_visibility on public.products;
create policy pos_product_visibility on public.products as restrictive for select to authenticated using (site_visible or (select my_role()) is not null);

CREATE OR REPLACE FUNCTION public.app_customer_card(p_id uuid DEFAULT NULL::uuid, p_code text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c customers;
begin
  if my_perm('cust') < 1 and my_perm('sell') < 2 then raise exception 'غير مسموح'; end if;
  if p_id is not null then select * into c from customers where user_id = p_id;
  else select * into c from customers where upper(code) = upper(trim(p_code)) and trim(p_code) <> ''; end if;
  if c.user_id is null then return '{"found":false}'; end if;
  return _card(c.user_id) || jsonb_build_object('user_id',c.user_id,'phone',c.phone,'joined',c.created_at,'purchases',
    (select coalesce(jsonb_agg(to_jsonb(x) order by x.at desc),'[]'::jsonb) from (
      select 'sale' kind, s.id, upper(right(s.id::text,6)) no, s.created_at at, s.total, s.location_id place,
        case when s.voided_at is not null then 'voided' when exists(select 1 from returns r where r.sale_id = s.id and r.status = 'posted') then 'returned' else 'done' end status from sales s where s.customer_id = c.user_id
      union all select 'order', o.id, o.order_no::text, o.placed_at, o.total, 'الموقع', o.status from orders o where o.customer_id = c.user_id
      order by 4 desc limit 20) x));
end $function$
;
CREATE OR REPLACE FUNCTION public.app_attend_set(p_user uuid, p_day date, p_in timestamp with time zone, p_out timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform need('people',2);
  if not can_person(p_user::text, 2) then raise exception 'غير مسموح'; end if;
  perform _pay_lock(p_user);
  if p_day is null or p_in is null then raise exception 'اكتب معاد الحضور'; end if;
  if p_day > (now() at time zone 'Africa/Cairo')::date then raise exception 'اليوم ده لسه ماجاش'; end if;
  if (p_in at time zone 'Africa/Cairo')::date <> p_day then raise exception 'معاد الحضور مش في نفس اليوم'; end if;
  if p_out <= p_in or p_out > p_in + interval '24 hours' then raise exception 'معاد الانصراف غير صحيح'; end if;
  if p_in > now() + interval '1 minute' or p_out > now() + interval '1 minute' then raise exception 'معاد الحضور أو الانصراف لسه ماجاش'; end if;
  insert into attendance(user_id, day, in_at, out_at) values (p_user, p_day, p_in, p_out)
    on conflict (user_id, day) do update set in_at = excluded.in_at, out_at = excluded.out_at, in_lat=null,in_lng=null,in_acc=null,in_dist=null,out_lat=null,out_lng=null,out_acc=null,out_dist=null;
end $function$
;

CREATE OR REPLACE FUNCTION public.app_attend_del(p_user uuid, p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform need('people',3);
  if not can_person(p_user::text, 3) then raise exception 'غير مسموح'; end if;
  perform _pay_lock(p_user);
  delete from attendance where user_id = p_user and day = p_day;
end $function$
;

create or replace function public.app_product_edit(p_id uuid,p jsonb) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  perform app_product_save(p_id,p->>'name',p->>'code',(p->>'price')::numeric,p->>'size_label',p->>'category',(p->>'active')::boolean);
  perform app_product_visibility(p_id,(p->>'site_visible')::boolean,p->>'image',p->>'description');
end $$;
revoke all on function public.app_product_edit(uuid,jsonb) from public,anon;
grant execute on function public.app_product_edit(uuid,jsonb) to authenticated;

notify pgrst,'reload schema';
commit;
