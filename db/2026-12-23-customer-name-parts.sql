-- اتطبق على القاعدة باسم customer_name_parts_birth_date
-- الاسم من 3 أجزاء وتاريخ الميلاد (اللقب والتاريخ اختياريين)
alter table public.customers add column if not exists first_name text, add column if not exists second_name text,
  add column if not exists last_name text, add column if not exists birth_date date;
drop function if exists public.site_customer_sync(text,text,text,text,text,boolean,text);
create or replace function public.site_customer_sync(p_name text, p_phone text, p_email text default null, p_governorate text default null, p_address text default null, p_marketing boolean default false, p_gender text default null, p_first text default null, p_second text default null, p_last text default null, p_birth date default null)
returns void language plpgsql security definer set search_path to 'public' as $function$
declare f text := left(nullif(trim(coalesce(p_first,'')),''),40); s text := left(nullif(trim(coalesce(p_second,'')),''),40); l text := left(nullif(trim(coalesce(p_last,'')),''),40);
begin
  if auth.uid() is null then raise exception 'لازم تسجيل دخول'; end if;
  if p_birth is not null and (p_birth < date '1900-01-01' or p_birth > current_date) then raise exception 'تاريخ الميلاد غير صحيح'; end if;
  insert into customers(user_id, name, phone, email, governorate, address, marketing_opt_in, gender, first_name, second_name, last_name, birth_date)
  values (auth.uid(), coalesce(nullif(trim(p_name),''),'عميل'), nullif(site_phone_norm(p_phone),''), nullif(trim(coalesce(p_email,'')),''), p_governorate, p_address, coalesce(p_marketing,false), nullif(p_gender,''), f, s, l, p_birth)
  on conflict (user_id) do update set
    name = coalesce(nullif(trim(p_name),''), customers.name),
    phone = coalesce(nullif(site_phone_norm(p_phone),''), customers.phone),
    email = coalesce(nullif(trim(coalesce(p_email,'')),''), customers.email),
    governorate = coalesce(p_governorate, customers.governorate),
    address = coalesce(p_address, customers.address),
    marketing_opt_in = coalesce(p_marketing, customers.marketing_opt_in),
    gender = coalesce(nullif(p_gender,''), customers.gender),
    first_name = coalesce(f, customers.first_name),
    second_name = coalesce(s, customers.second_name),
    last_name = case when f is not null then l else customers.last_name end,
    birth_date = case when f is not null then p_birth else customers.birth_date end,
    updated_at = now();
end $function$;
revoke all on function public.site_customer_sync(text,text,text,text,text,boolean,text,text,text,text,date) from public, anon;
grant execute on function public.site_customer_sync(text,text,text,text,text,boolean,text,text,text,text,date) to authenticated;
