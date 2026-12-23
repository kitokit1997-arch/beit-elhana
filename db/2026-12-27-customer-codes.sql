-- كود العميل الجديد: 8 خانات = أول حرف من الاسم (لاتيني، X لو مفيش) + يوم التسجيل بتوقيت القاهرة (رقمين) + 5 خانات عشوائية.
-- 5 خانات من 31 رمز (من غير 0 O 1 I L) = حوالي 28.6 مليون احتمال لكل حرف ويوم، من مصدر عشوائي قوي.
-- الكود القديم بيتغير مرة واحدة ويتحفظ في customer_code_history. المكتوب على الفواتير والطلبات القديمة بيفضل زي ما هو.
-- بيتطبق بعد 2026-12-26-3. إعادة التشغيل آمنة: الكود اللي على الشكل الجديد ما بيتغيرش.

create table if not exists public.customer_code_history(
  code text primary key,
  customer_id uuid not null,   -- من غير مفتاح خارجي: السجل يفضل حتى لو العميل اتمسح
  replaced_at timestamptz not null default now()
);
create index if not exists customer_code_history_customer on public.customer_code_history(customer_id);
alter table public.customer_code_history enable row level security;
revoke all on public.customer_code_history from public, anon, authenticated;

-- المحاولات الغلط على كود الخصم (العنوان متشفر بـ md5، وبيتمسح بعد يوم)
create table if not exists public.code_misses(who text not null, at timestamptz not null default now());
create index if not exists code_misses_who on public.code_misses(who, at);
create index if not exists code_misses_at on public.code_misses(at);
alter table public.code_misses enable row level security;
revoke all on public.code_misses from public, anon, authenticated;

create or replace function public._code_ok(p_code text) returns boolean
language sql immutable set search_path to 'public' as $$
  select coalesce(p_code ~ '^[A-Z][0-3][0-9][2-9A-HJKMNP-Z]{5}$', false)
$$;

-- أول حرف في الاسم بعد فك التشكيل والهمزات، وأي رقم أو رمز قبله بيتخطى
create or replace function public._code_letter(p_name text) returns text
language sql immutable set search_path to 'public' as $$
  select coalesce(substring(translate(upper(normalize(coalesce(p_name,''), NFKD) collate "C"),
    'ءاٱبپتةثجچحخدذرزژسشصضطظعغفڤقكکگلمنهھہويىی',
    'AAABPTHTGGHKDZRZZSSSDTZAGFVKKKGLMNHHHWYYY') from '[A-Z]'), 'X')
$$;

-- المكان الوحيد اللي بيطلع منه كود عميل
create or replace function public._new_customer_code(p_name text, p_at timestamptz) returns text
language plpgsql volatile security definer set search_path to 'public' as $$
declare abc constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; pre text; c text; b bytea; v int;
begin
  pre := _code_letter(p_name) || to_char(coalesce(p_at, now()) at time zone 'Africa/Cairo', 'DD');
  for tries in 1..100 loop
    c := '';
    while length(c) < 5 loop
      b := extensions.gen_random_bytes(16);
      for i in 0..15 loop
        v := get_byte(b, i) & 31;   -- 0..31 متساوية، و31 بتترمي عشان مفيش رمز ياخد فرصة أكتر
        if v < 31 and length(c) < 5 then c := c || substr(abc, v + 1, 1); end if;
      end loop;
    end loop;
    c := pre || c;
    if not exists(select 1 from customers where upper(code) = c) and not exists(select 1 from customer_code_history where code = c) then return c; end if;
  end loop;
  raise exception 'مش قادر يعمل كود، جرب تاني';
end $$;

create or replace function public._customer_code(p_id uuid) returns text
language plpgsql security definer set search_path to 'public' as $$
declare k customers;
begin
  select * into k from customers where user_id = p_id for update;
  if not found then raise exception 'العميل مش موجود'; end if;
  while coalesce(k.code,'') = '' loop
    begin
      update customers set code = _new_customer_code(coalesce(nullif(trim(k.first_name),''), k.name), k.created_at), updated_at = now()
        where user_id = p_id returning code into k.code;
    exception when unique_violation then k.code := null;   -- نفس الكود اتاخد في نفس اللحظة
    end;
  end loop;
  return k.code;
end $$;

-- أي كود بيتشال (تغيير أو دمج حساب) بيتحفظ
create or replace function public.trg_customer_code_keep() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  insert into customer_code_history(code, customer_id) values (upper(trim(old.code)), old.user_id) on conflict (code) do nothing;
  return null;
end $$;
drop trigger if exists t_customer_code_upd on public.customers;
create trigger t_customer_code_upd after update of code on public.customers for each row
  when (coalesce(trim(old.code),'') <> '' and old.code is distinct from new.code) execute function public.trg_customer_code_keep();
drop trigger if exists t_customer_code_del on public.customers;
create trigger t_customer_code_del after delete on public.customers for each row
  when (coalesce(trim(old.code),'') <> '') execute function public.trg_customer_code_keep();

-- الكتابة المباشرة على الجدول (حتى من المدير) ما تكتبش كود. لازم تفضل security invoker عشان current_user يبقى المتصل نفسه
create or replace function public.trg_customer_code_guard() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if current_user in ('anon','authenticated') and (case when tg_op = 'INSERT' then new.code is not null else new.code is distinct from old.code end) then
    raise exception 'كود العميل بيتعمل لوحده، مينفعش يتكتب بالإيد';
  end if;
  return new;
end $$;
drop trigger if exists t_customer_code_guard on public.customers;
create trigger t_customer_code_guard before insert or update of code on public.customers for each row execute function public.trg_customer_code_guard();

-- صاحب كود مكتوب على فاتورة: الحالي، ولو اتغير يبقى من السجل. للمراجع القديمة بس، مش بيدي خصم
create or replace function public._code_owner(p_code text) returns uuid
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select user_id from customers where upper(code) = upper(trim(p_code))),
    (select customer_id from customer_code_history where code = upper(trim(p_code))))
$$;

do $$ declare s text; a text; begin
  s := pg_get_functiondef('public.trg_sale_commission()'::regprocedure);
  a := 'select user_id into own from customers where upper(code) = upper(trim(new.code));';
  if strpos(s, '_code_owner') = 0 then
    if strpos(s, a) = 0 then raise exception 'الدالة trg_sale_commission اتغيرت'; end if;
    execute replace(s, a, 'own := _code_owner(new.code);');
  end if;
  s := pg_get_functiondef('public.site_link_claim(text)'::regprocedure);
  a := '  delete from customers where user_id = s.user_id;';
  if strpos(s, 'customer_code_history') = 0 then
    if strpos(s, a) = 0 then raise exception 'الدالة site_link_claim اتغيرت'; end if;
    execute replace(s, a, a || '
  update customer_code_history set customer_id = me where customer_id = s.user_id;');
  end if;
end $$;

-- ========== حد المحاولات الغلط على الدوال المفتوحة للزوار ==========
-- 20 كود غلط في 10 دقايق للجهاز/الشبكة، و3000 في الساعة لكل الموقع. الصح ما بيتحسبش، ولا الناقص (مش 8 خانات)، والفريق من غير حد
create or replace function public._code_who() returns text
language plpgsql stable set search_path to 'public' as $$
declare h jsonb;
begin
  begin h := nullif(current_setting('request.headers', true),'')::jsonb; exception when others then h := null; end;
  return coalesce(md5(coalesce(nullif(trim(h->>'cf-connecting-ip'),''), nullif(trim(split_part(h->>'x-forwarded-for',',',1)),''))), 'none');
end $$;

create or replace function public._code_gate() returns void
language plpgsql volatile security definer set search_path to 'public' as $$
declare w text := _code_who();
begin
  if my_role() is not null then return; end if;
  if w <> 'none' then
    perform pg_advisory_xact_lock(hashtextextended('code_misses:'||w, 0));   -- طلبات كتير مع بعض ما تعدّيش الحد
  end if;
  if (w <> 'none' and (select count(*) from code_misses where who = w and at > now() - interval '10 minutes') >= 20)
    or (select count(*) from code_misses where at > now() - interval '1 hour') >= 3000 then
    raise exception 'محاولات كثيرة. انتظر 10 دقائق ثم حاول مرة أخرى.' using errcode = 'BH429';
  end if;
end $$;

create or replace function public._code_miss(p_code text) returns void
language plpgsql volatile security definer set search_path to 'public' as $$
begin
  if not _code_ok(p_code) or my_role() is not null then return; end if;
  delete from code_misses where at < now() - interval '1 day';
  insert into code_misses(who) values (_code_who());
end $$;

-- للموقع: من غير رقم ولا اسم صاحب الكود ولا خصمه الخاص، و buyer_pct هو خصم اللي بيسأل
create or replace function public.app_code_public(p_code text) returns jsonb
language plpgsql volatile security definer set search_path to 'public' as $$
declare r jsonb; cd text := upper(trim(coalesce(p_code,'')));
begin
  if cd <> '' then perform _code_gate(); end if;
  r := _code_rule(cd, case when cd <> '' then auth.uid() end);
  if cd <> '' and not (r->>'found')::boolean then perform _code_miss(cd); end if;
  return r - 'owner' - 'owner_name' - 'owner_discount' - 'pct' || jsonb_build_object('buyer_pct', coalesce(r->'pct', r->'buyer_pct'));
end $$;

do $$ declare s text; begin
  s := pg_get_functiondef('public.app_site_apply_code(uuid,text)'::regprocedure);
  if strpos(s, '_code_gate') = 0 then
    if strpos(s, '  r := _code_rule(cd, o.customer_id);') = 0 or strpos(s, '    ''owner_name'',r->''owner_name'',''owner_level''') = 0
      or strpos(s, 'if cd = '''' or not (r->>''found'')::boolean then return') = 0 then raise exception 'الدالة app_site_apply_code اتغيرت'; end if;
    s := replace(s, '  r := _code_rule(cd, o.customer_id);', '  if cd <> '''' then perform _code_gate(); end if;
  r := _code_rule(cd, o.customer_id);');
    s := replace(s, 'if cd = '''' or not (r->>''found'')::boolean then return', 'if cd = '''' or not (r->>''found'')::boolean then perform _code_miss(cd); return');
    execute replace(s, '''owner_name'',r->''owner_name'',', '');
  end if;
end $$;

-- ========== العملاء الموجودين: مرة واحدة ==========
do $$ declare k record; begin
  for k in select user_id, coalesce(nullif(trim(first_name),''), name) nm, created_at from customers where coalesce(trim(code),'') <> '' and not _code_ok(code) order by user_id for update loop
    update customers set code = _new_customer_code(k.nm, k.created_at) where user_id = k.user_id;
  end loop;
end $$;

do $$ declare f record; begin
  for f in select oid::regprocedure p from pg_proc where pronamespace = 'public'::regnamespace and proname in
      ('_code_ok','_code_letter','_new_customer_code','_customer_code','trg_customer_code_keep','trg_customer_code_guard','_code_owner','_code_who','_code_gate','_code_miss') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.p);
  end loop;
end $$;
notify pgrst, 'reload schema';
