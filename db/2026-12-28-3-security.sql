-- مراجعة الأمان: تقفيل بس. مفيش بيانات بتتمسح، والتشغيل أكتر من مرة آمن.
-- بيتشغل بعد 2026-12-28-1 و 2026-12-28-2 (ويشتغل من غيرهم كمان).
begin;
set local lock_timeout = '5s';

-- 1) حساب الموظف الموقوف ما يفضلش عنده إدارة الموقع. إدارة الموقع اللي مالهاش حساب كاشير زي ما هي
create or replace function public.is_site_admin() returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists(select 1 from site_admins where user_id = auth.uid())
     and not exists(select 1 from profiles where user_id = auth.uid() and active is not true)
$$;
create or replace function public.site_is_admin() returns boolean
language sql stable security definer set search_path to 'public' as $$ select public.is_site_admin() $$;

-- 2) إيقاف الحساب أو كلمة سر جديدة من المدير: الأجهزة المفتوحة بتطلع. لو المسح فشل، الإيقاف نفسه بيكمل
create or replace function public._end_sessions(p_user uuid) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if to_regclass('auth.sessions') is not null then delete from auth.sessions where user_id = p_user; end if;
  if to_regclass('auth.refresh_tokens') is not null then delete from auth.refresh_tokens where user_id = p_user::text; end if;
exception when others then raise warning 'end_sessions: %', sqlerrm;
end $$;
revoke all on function public._end_sessions(uuid) from public, anon, authenticated;

create or replace function public.trg_profile_stop() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  perform _end_sessions(new.user_id);
  return null;
end $$;
revoke all on function public.trg_profile_stop() from public, anon, authenticated;
drop trigger if exists t_profile_stop on public.profiles;
create trigger t_profile_stop after update of active on public.profiles
  for each row when (old.active is true and new.active is not true) execute function public.trg_profile_stop();

create or replace function public.app_admin_set_password(p_user uuid, p_password text) returns void
language plpgsql security definer set search_path to 'public', 'extensions' as $$
begin
  if my_role() is distinct from 'manager' then raise exception 'غير مسموح'; end if;
  if length(coalesce(p_password,'')) < 6 then raise exception 'كلمة السر لازم 6 حروف على الأقل'; end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now() where id = p_user;
  if p_user is distinct from auth.uid() then perform _end_sessions(p_user); end if;
end $$;

-- 3) مبالغ وأسعار لازم تكون رقم حقيقي. not valid: القديم ما بيتفحصش
do $$ declare c text[]; begin
  foreach c slice 1 in array array[
    ['expenses','expenses_amount_sane','amount < 1e9'],
    ['staff_adjust','staff_adjust_amount_sane','amount < 1e9'],
    ['products','products_price_sane','price >= 0 and price < 1e9'],
    ['sale_items','sale_items_price_sane','price >= 0 and price < 1e9']] loop
    if not exists(select 1 from pg_constraint where conname = c[2] and conrelid = ('public.'||c[1])::regclass) then
      execute format('alter table public.%I add constraint %I check (%s) not valid', c[1], c[2], c[3]);
    end if;
  end loop;
end $$;

-- 4) حد لطلبات الموقع من الزوار. الموظفين برة الحد
create table if not exists public.site_hits(kind text not null, who text not null, at timestamptz not null default now());
create index if not exists site_hits_who on public.site_hits(kind, who, at);
create index if not exists site_hits_at on public.site_hits(at);
alter table public.site_hits enable row level security;
revoke all on public.site_hits from public, anon, authenticated;

create or replace function public.trg_order_guard() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare w text;
begin
  if my_role() is not null then return new; end if;
  if length(new.name) > 100 then raise exception 'الاسم طويل، اكتبه مختصرًا'; end if;
  if length(new.email) > 200 then new.email := null; end if;
  new.address := left(new.address, 500); new.note := left(new.note, 1000);
  w := _code_who();
  perform pg_advisory_xact_lock(hashtextextended('site_hits:p:'||new.phone, 0));
  if (select count(*) from site_hits where kind = 'order_phone' and who = md5(new.phone) and at > now() - interval '1 hour') >= 10
    or (w <> 'none' and (select count(*) from site_hits where kind = 'order_ip' and who = w and at > now() - interval '1 hour') >= 40) then
    raise exception 'وصلتنا طلبات كثيرة خلال وقت قصير. حاول بعد ساعة أو تواصل معنا عبر واتساب' using errcode = 'BH429';
  end if;
  delete from site_hits where at < now() - interval '1 day';
  insert into site_hits(kind, who) values ('order_phone', md5(new.phone)), ('order_ip', w);
  return new;
end $$;
revoke all on function public.trg_order_guard() from public, anon, authenticated;
drop trigger if exists t_order_guard on public.orders;
create trigger t_order_guard before insert on public.orders for each row execute function public.trg_order_guard();

-- 5) رقم متسجل لعميل تاني: العميل ما ياخدوش من الموقع، وطلبه بيكمل عادي. الموظف بيشوف رسالة التكرار زي ما هي
create or replace function public.trg_customer_phone() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.phone is null then return new; end if;
  if tg_op = 'UPDATE' and new.phone is not distinct from old.phone then return new; end if;
  if exists(select 1 from auth.users where id = new.user_id)
     and exists(select 1 from customers c where c.phone = new.phone and c.user_id <> new.user_id
                and (my_role() is null or not exists(select 1 from auth.users u where u.id = c.user_id))) then
    if tg_op = 'UPDATE' then new.phone := old.phone;
    else new.phone := (select phone from customers where user_id = new.user_id); end if;
  end if;
  return new;
end $$;

-- 6) مخزن صور الموقع: صور بس وبحد للحجم (نفس حد 2026-12-28-2، ولو مش متحددين قبل كده)
do $$ begin
  if to_regclass('storage.buckets') is null then return; end if;
  update storage.buckets set file_size_limit = coalesce(file_size_limit, 5242880),
    allowed_mime_types = coalesce(allowed_mime_types, array['image/webp','image/jpeg','image/png'])
    where id = 'site-media' and (file_size_limit is null or allowed_mime_types is null);
end $$;

-- 7) صلاحيات مالهاش لازمة
do $$ declare x text := case when current_setting('server_version_num')::int >= 170000 then ', maintain' else '' end; f regprocedure; begin
  execute 'revoke truncate, references, trigger'||x||' on all tables in schema public from anon, authenticated';
  execute 'alter default privileges in schema public revoke truncate, references, trigger'||x||' on tables from anon, authenticated';
  for f in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname like 'app\_site\_admin\_%' loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  if to_regprocedure('public.site_guard_order_item_price()') is not null then
    alter function public.site_guard_order_item_price() set search_path to 'public'; end if;
end $$;

commit;
notify pgrst, 'reload schema';
