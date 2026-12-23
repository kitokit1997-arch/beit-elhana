-- ٣ مستويات بنسب صفر + كيو آر العميل برقم سري منفصل عن كود الخصم.
-- بيتشغّل بعد 2026-12-25-customers-dayclose.sql، وينفع يتشغّل أكتر من مرة.

-- ========== المستويات ==========
-- مرة واحدة بس (القيم القديمة محفوظة في mig_20261226)، عشان إعادة التشغيل ماتمسحش تعديلات الإعدادات
do $$ begin
  if not exists(select 1 from app_settings where key = 'mig_20261226') then
    insert into app_settings(key, value) select 'mig_20261226', jsonb_build_object(
      'levels',(select coalesce(jsonb_agg(to_jsonb(l) order by l.id),'[]') from customer_levels l),
      'settings',(select coalesce(jsonb_object_agg(key, value),'{}') from app_settings where key in ('code_buyer_discount','code_owner_commission')))::text;
    delete from customer_levels where name not in ('جديد','فضي','ذهبي');
    insert into customer_levels(name, min_total, discount_pct, buyer_pct, commission_pct, sort)
      values ('جديد',0,0,0,0,1), ('فضي',1000,0,0,0,2), ('ذهبي',3000,0,0,0,3)
      on conflict (name) do update set min_total = excluded.min_total, discount_pct = 0, buyer_pct = 0, commission_pct = 0, sort = excluded.sort;
    insert into app_settings(key, value) values ('code_buyer_discount','0'), ('code_owner_commission','0')
      on conflict (key) do update set value = '0', updated_at = now();
  end if;
end $$;
-- المستويات ٣ بالظبط: القيم بتتعدل من الإعدادات، ومفيش إضافة ولا مسح
revoke insert, delete, truncate on public.customer_levels from anon, authenticated;

create or replace function public._tier(p_id uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  with w as (select coalesce((select nullif(value,'')::int from app_settings where key = 'level_window_days'),180) d),
  s as (select round(coalesce((select sum(total) from orders where customer_id = p_id and status = 'delivered' and placed_at >= now() - make_interval(days => d)),0)
      + coalesce((select sum(points_earned) from sales where customer_id = p_id and created_at >= now() - make_interval(days => d)),0),2) v from w),
  l as (select c.* from customer_levels c, s where min_total <= v order by min_total desc limit 1),
  p as (select least(greatest(coalesce((select discount_pct from l),0),0),1) own,
    coalesce((select buyer_pct from l), (select nullif(value,'')::numeric from app_settings where key = 'code_buyer_discount'), 0) buy,
    coalesce((select commission_pct from l), (select nullif(value,'')::numeric from app_settings where key = 'code_owner_commission'), 0) com)
  select jsonb_build_object('spent',v,'window',d,'window_days',d,
    'level',coalesce((select name from l),(select name from customer_levels order by min_total limit 1),'—'),'discount',own,'own_pct',own,
    'buyer_pct',least(greatest(buy,0),1),'commission_pct',least(greatest(com,0),1),
    'next',(select jsonb_build_object('name',name,'min_total',min_total,'left',min_total - v) from customer_levels where min_total > v order by min_total limit 1))
  from w, s, p
$$;

-- ========== كيو آر العميل ==========
-- الجدول مقفول على الكل، والوصول بالدوال بس. لو حسابين اتدمجوا (?join=) الكيو آر القديم بيفضل شغال
create table if not exists public.customer_qr (
  token text primary key default replace(gen_random_uuid()::text,'-',''),
  customer_id uuid not null references public.customers(user_id) on delete cascade,
  created_at timestamptz not null default now());
create index if not exists customer_qr_customer on public.customer_qr(customer_id);
alter table public.customer_qr enable row level security;
revoke all on public.customer_qr from public, anon, authenticated;

create or replace function public.trg_customer_qr() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  insert into customer_qr(customer_id) values (new.user_id);
  return null;
end $$;
drop trigger if exists t_customer_qr on public.customers;
create trigger t_customer_qr after insert on public.customers for each row execute function public.trg_customer_qr();
insert into public.customer_qr(customer_id) select user_id from public.customers c where not exists(select 1 from public.customer_qr q where q.customer_id = c.user_id);

create or replace function public._card(p_id uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare cd text := _customer_code(p_id);
begin
  return (select _tier(p_id) - 'window' - 'discount' || jsonb_build_object('found',true,'code',cd,'name',name,'points',points_lifetime,'cashback',cashback_balance,
    'commission_balance',commission_balance,'commission_pending',commission_pending,
    'qr_token',(select token from customer_qr where customer_id = p_id order by created_at, token limit 1)) from customers where user_id = p_id);
end $$;

create or replace function public.app_customer_by_token(p_token text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare id uuid;
begin
  if my_perm('cust') < 1 and my_perm('sell') < 2 then raise exception 'غير مسموح'; end if;
  select customer_id into id from customer_qr where token = lower(trim(p_token));
  if id is null then return '{"found":false}'; end if;
  return app_customer_card(id);
end $$;

-- الكارت العام اتقفل: للفريق بس
create or replace function public.site_card_public(p_code text) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if my_perm('cust') < 1 and my_perm('sell') < 2 then raise exception 'غير مسموح'; end if;
  return coalesce((select jsonb_build_object('found',true,'first_name',coalesce(nullif(first_name,''),split_part(trim(name),' ',1)),'level',t->'level','buyer_pct',t->'buyer_pct')
    from customers, _tier(user_id) t where upper(code) = upper(trim(p_code)) and trim(p_code) <> ''), '{"found":false}');
end $$;

do $$ declare s text; f record; begin
  s := pg_get_functiondef('public.site_link_claim(text)'::regprocedure);
  if strpos(s, 'customer_qr') = 0 then
    if strpos(s, '  delete from customers where user_id = s.user_id;') = 0 then raise exception 'الدالة site_link_claim اتغيرت'; end if;
    execute replace(s, '  delete from customers where user_id = s.user_id;', '  update customer_qr set customer_id = me where customer_id = s.user_id;
  delete from customers where user_id = s.user_id;');
  end if;
  for f in select oid::regprocedure p, proname n from pg_proc where pronamespace = 'public'::regnamespace
      and proname in ('_tier','_card','trg_customer_qr','app_customer_by_token','site_card_public') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.p);
    if f.n in ('app_customer_by_token','site_card_public') then execute format('grant execute on function %s to authenticated', f.p); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
