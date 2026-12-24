-- دفعة 6: الخصم اليدوي لأي بايع، خانة صلاحية واحدة للوظيفة، كارت الفرع، فتح الفاتورة، وتقفيل الأوبن داي المقفول.
-- بيتشغل بعد 2026-12-28-3-security.sql. إضافات بس، ومفيش بيانات بتتغير، والتشغيل أكتر من مرة آمن.
begin;
set local lock_timeout = '5s';

-- ========== تعديل الدوال الموجودة ==========
-- كل تعديل: الدالة، القديم، الجديد. لو الجديد موجود (أو القديم اتشال) يبقى اتعمل قبل كده
do $$ declare e text[]; s text; ln text := $q$raise exception 'الخصم للمدير بس'; end if;$q$; begin
  -- 1) الخصم اليدوي لأي حد بيبيع (sell>=2 في مكانه). اللي عمله متسجل في الفاتورة: sales.user_id و employee
  foreach e slice 1 in array array[
    ['app_sell_disc(text,jsonb,uuid,text,numeric)', $q$  if pct > 0 and my_role() is distinct from 'manager' then $q$],
    ['app_sell_pay(text,jsonb,uuid,text,numeric,text)', $q$  if pct > 0 and my_role() is distinct from 'manager' then $q$],
    ['app_sell_pay_v5(text,jsonb,uuid,numeric,numeric,text,text,uuid,text,text)', $q$    if man > 0 and my_role() is distinct from 'manager' then $q$],
    ['app_sell_pay_v6(text,jsonb,uuid,numeric,numeric,text,text,uuid,text,text,numeric,jsonb)', $q$  if (man > 0 or amt > 0) and my_role() is distinct from 'manager' then $q$]
  ] loop
    s := pg_get_functiondef(('public.'||e[1])::regprocedure);
    if strpos(s, 'الخصم للمدير بس') > 0 then
      if strpos(s, e[2]||ln||E'\n') = 0 then raise exception 'الدالة % اتغيرت', e[1]; end if;
      execute replace(s, e[2]||ln||E'\n', '');
    end if;
  end loop;
  foreach e slice 1 in array array[
    -- 2) كل حركات المخزون بتعدي من هنا: مكان مقفول ما يستقبلش ولا يبيع ولا يتسحب منه. الصرف منه والمرتجع شغالين عشان البضاعة ترجع للفرع
    ['_move(text,uuid,integer,text,uuid,text,boolean,text)', $q$begin
  if p_delta < 0 and not exists$q$, $q$begin
  if p_kind in ('sale','gift','receive','issue_in','withdrawal') and exists(select 1 from locations where id=p_loc and closed) then
    raise exception 'الأوبن داي ده اتقفل'; end if;
  if p_delta < 0 and not exists$q$],
    -- 3) اختيار الأوبن داي يظهر لكل موظفيه اللي بيعملوا أي حركة، مش البايع بس
    ['app_od_mine()', $q$my_perm('sell') >= 2 and location_id$q$,
      $q$greatest(my_perm('sell'),my_perm('move_recv'),my_perm('move_issue'),my_perm('move_ret'),my_perm('wd'),my_perm('exp')) >= 2 and location_id$q$]
  ] loop
    s := pg_get_functiondef(('public.'||e[1])::regprocedure);
    if strpos(s, e[3]) = 0 then
      if strpos(s, e[2]) = 0 then raise exception 'الدالة % اتغيرت', e[1]; end if;
      execute replace(s, e[2], e[3]);
    end if;
  end loop;
end $$;

-- ========== خانة صلاحية واحدة ==========
-- الدمج جوه الـupdate نفسه: ضغطتين مع بعض على خانتين مختلفتين الاتنين بيتسجلوا
create or replace function public.app_job_perm_set(p_key text, p_perm text, p_level int) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare r jsonb;
begin
  if my_role() is distinct from 'manager' then raise exception 'غير مسموح'; end if;
  if p_key = 'gm' then raise exception 'صلاحيات المدير العام مابتتغيرش'; end if;
  if p_perm is null or not p_perm = any(_pages()) or p_level is null or p_level not between 0 and 3 then raise exception 'الصلاحيات غير صحيحة'; end if;
  update jobs set perms = perms || jsonb_build_object(p_perm, p_level) where key = p_key returning perms into r;
  if not found then raise exception 'الوظيفة مش موجودة'; end if;
  return _perms_full(r);
end $$;

-- ========== كارت الفرع ==========
-- نفس حساب _day_close: البيع والمرتجع بوقتهم بتوقيت القاهرة، والمصروف بـ expense_date
create or replace function public._loc_sums(p_loc text, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  with r as (select p_from::timestamp at time zone 'Africa/Cairo' a, (p_to+1)::timestamp at time zone 'Africa/Cairo' b),
  s as (select count(*) n, coalesce(sum(total),0) total, coalesce(sum(discount_amount),0) disc from sales, r where location_id = p_loc and created_at >= a and created_at < b),
  rt as (select count(*) n, coalesce(sum(x.total),0) total from r, returns x left join sales z on z.id = x.sale_id
    where x.status = 'posted' and coalesce(x.location_id, z.location_id) = p_loc and x.created_at >= a and x.created_at < b),
  e as (select coalesce(sum(amount),0) v from expenses where location_id = p_loc and expense_date between p_from and p_to)
  select jsonb_build_object('sales',jsonb_build_object('count',s.n,'total',s.total,'discount',s.disc,'avg',case when s.n > 0 then round(s.total/s.n,2) else 0 end,
    'returns',rt.total,'returns_count',rt.n),'expenses',e.v,'net',s.total - rt.total - e.v) from s, rt, e
$$;

create or replace function public.app_loc_card(p_location text, p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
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
    || (with s as (select x.* from sales x where x.location_id = l.id and x.created_at >= f::timestamp at time zone 'Africa/Cairo' and x.created_at < (t+1)::timestamp at time zone 'Africa/Cairo'),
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
end $$;

-- ========== فتح فاتورة ==========
-- لمن يقدر يفتح كارت العميل صاحبها، أو يشوف الفاتورة/الطلب من مكانه (نفس شروط الـRLS)
create or replace function public.app_bill_get(p_kind text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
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
      'returned',back,'returns',rn,'status',case when rn = 0 then 'done' when rq >= sq then 'returned' else 'partial' end,
      'employee',case when boss then s.employee end,'disc_by',case when boss and src like 'manual%' then coalesce(_person_json(s.user_id)->>'name', s.employee) end,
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
      'returned',back,'returns',rn,'status',o.status,'employee',null,'disc_by',null,'cust_name',o.name);
  end if;
  raise exception 'نوع الفاتورة غير صحيح';
end $$;

do $$ declare f record; begin
  for f in select oid::regprocedure p, proname n from pg_proc where pronamespace = 'public'::regnamespace and proname in ('app_job_perm_set','_loc_sums','app_loc_card','app_bill_get') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.p);
    if f.n ~ '^app_' then execute format('grant execute on function %s to authenticated', f.p); end if;
  end loop;
end $$;

commit;
notify pgrst, 'reload schema';
