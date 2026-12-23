-- تعديل الموقع من جوه الموقع: كل الحفظ بيعدي على دوال بتفحص is_site_admin وبتراجع النص والصورة.
-- إضافة بس: مفيش جدول ولا دالة ولا سياسة قديمة بتتغير، والتشغيل أكتر من مرة آمن.

-- نص عادي: من غير < > ومن غير حروف تحكم، وبحد أقصى للطول
create or replace function public._site_text(v text, p_max int, p_label text default 'النص') returns text
language plpgsql immutable set search_path to 'public' as $$
declare t text := nullif(btrim(regexp_replace(coalesce(v,''), '[\x01-\x08\x0b\x0c\x0e-\x1f]', '', 'g')), '');
begin
  if t ~ '[<>]' then raise exception '% فيه علامة < أو >، شيلها', p_label; end if;
  if length(t) > p_max then raise exception '% طويل. أقصى حاجة % حرف', p_label, p_max; end if;
  return t;
end $$;

-- صورة: اسم صورة من الموقع، أو صورة مرفوعة على مخزن الموقع. أي لينك تاني مرفوض
create or replace function public._site_img(v text) returns text
language plpgsql immutable set search_path to 'public' as $$
declare t text := nullif(btrim(coalesce(v,'')), '');
begin
  if t is null then return null; end if;
  if length(t) > 300 or t ~ '\.\.' or t !~ '^([A-Za-z0-9_-]+|assets/[A-Za-z0-9_/.-]+\.(webp|png|jpg)|https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/site-media/[A-Za-z0-9_/.-]+\.(webp|png|jpe?g))$'
    then raise exception 'الصورة لازم تترفع من هنا (JPG أو PNG أو WEBP)'; end if;
  return t;
end $$;

create or replace function public._site_need() returns void
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not coalesce(is_site_admin(), false) then raise exception 'غير مسموح. ادخل بحساب إدارة الموقع' using errcode = '42501'; end if;
end $$;

-- مراجعة قيمة جزء من المحتوى قبل ما تتحفظ
create or replace function public._site_content_check(p_key text, p_kind text, v text) returns text
language plpgsql immutable set search_path to 'public' as $$
declare j jsonb; r record;
begin
  if p_key !~ '^[a-z0-9][A-Za-z0-9._-]{1,80}$' then raise exception 'اسم الجزء مش مظبوط'; end if;
  if v is null then raise exception 'مفيش حاجة تتحفظ'; end if;
  if length(v) > 8000 then raise exception 'النص طويل. أقصى حاجة 8000 حرف'; end if;
  if p_key like 'x.%' then
    -- بيانات منتج/قسم/بانر/فرع: مجموعة خانات نصها عادي
    if p_kind <> 'text' or p_key !~ '^x\.((product|comps|recipe|cat|rxcat|hero|branch)\.[A-Za-z0-9_-]{1,60}|contact|offers)$' then raise exception 'اسم الجزء مش مظبوط'; end if;
    begin j := v::jsonb; exception when others then raise exception 'البيانات مش مظبوطة'; end;
    if jsonb_typeof(j) <> 'object' then raise exception 'البيانات مش مظبوطة'; end if;
    if v ~ '[<>]' or v ~* '\\u00(3c|3e)' then raise exception 'النص فيه علامة < أو >، شيلها'; end if;
    for r in select * from jsonb_each(j) loop
      if r.key in ('image','back','front','images') then
        if jsonb_typeof(r.value) = 'object' then perform _site_img(x.value) from jsonb_each_text(r.value) x;
        else perform _site_img(r.value #>> '{}'); end if;
      elsif r.key in ('link','facebook','instagram','group') then
        if coalesce(r.value #>> '{}','') !~ '^(https://[^\s"''\\]+)?$' then raise exception 'اللينك لازم يبدأ بـ https://'; end if;
      end if;
    end loop;
    return j::text;
  end if;
  if p_kind = 'image' then return _site_img(v);
  elsif p_kind in ('text','html') then
    -- التلوين المسموح بس: b / em / bdi / span / br وكلاس بسيط
    if regexp_replace(v, '</?(b|em|bdi|span|br)( class="[A-Za-z0-9 _-]{1,40}")?\s*/?>', '', 'gi') ~ '[<>]' then raise exception 'النص فيه كود مش مسموح'; end if;
    return v;
  end if;
  raise exception 'النوع ده مش بيتعدل من هنا';
end $$;

create or replace function public.app_site_content_save(p_key text, p_kind text, p_label text, p_value text, p_publish boolean default false) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v text;
begin
  perform _site_need();
  v := _site_content_check(p_key, p_kind, p_value);
  insert into site_content(key, kind, label, value, draft, updated_at, updated_by, published_at)
  values (p_key, p_kind, left(_site_text(p_label, 200), 120), case when p_publish then v end, case when p_publish then null else v end, now(), auth.uid(), case when p_publish then now() end)
  on conflict (key) do update set kind = excluded.kind, label = coalesce(excluded.label, site_content.label),
    value = case when p_publish then v else site_content.value end, draft = case when p_publish then null else v end,
    updated_at = now(), updated_by = auth.uid(), published_at = case when p_publish then now() else site_content.published_at end;
end $$;

-- إلغاء مسودة: المنشور يفضل زي ما هو
create or replace function public.app_site_content_discard(p_key text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  perform _site_need();
  delete from site_content where key = p_key and value is null;
  update site_content set draft = null, updated_at = now(), updated_by = auth.uid() where key = p_key;
end $$;

-- ---------- الوصفات ----------
create or replace function public._site_recipe(p jsonb) returns jsonb
language plpgsql immutable set search_path to 'public' as $$
declare ings jsonb; steps jsonb; prods jsonb; t text := _site_text(p->>'title', 120, 'اسم الوصفة'); c text := p->>'category';
begin
  if t is null then raise exception 'اكتب اسم الوصفة'; end if;
  if c is null or c not in ('breakfast','lunch','dinner','salads','touch','snacks','dessert','drinks') then raise exception 'اختار قسم الوصفة'; end if;
  if jsonb_typeof(p->'ingredients') is distinct from 'array' or jsonb_typeof(p->'steps') is distinct from 'array' then raise exception 'البيانات مش مظبوطة'; end if;
  if jsonb_array_length(p->'ingredients') > 60 or jsonb_array_length(p->'steps') > 60 then raise exception 'أقصى حاجة 60 مكون و60 خطوة'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('t', _site_text(i->>'t', 200, 'المكون'), 'sku', case when i->>'sku' ~ '^[A-Za-z0-9_-]{1,60}$' then i->>'sku' end) order by n), '[]')
    into ings from jsonb_array_elements(p->'ingredients') with ordinality a(i, n) where btrim(coalesce(i->>'t','')) <> '';
  select coalesce(jsonb_agg(_site_text(s, 600, 'الخطوة') order by n), '[]')
    into steps from jsonb_array_elements_text(p->'steps') with ordinality a(s, n) where btrim(coalesce(s,'')) <> '';
  select coalesce(jsonb_agg(k order by n), '[]') into prods from (select i->>'sku' k, min(n) n from jsonb_array_elements(ings) with ordinality a(i, n) where i->>'sku' is not null group by 1) x;
  if jsonb_array_length(ings) = 0 then raise exception 'اكتب مكون واحد على الأقل'; end if;
  if jsonb_array_length(steps) = 0 then raise exception 'اكتب خطوة واحدة على الأقل'; end if;
  return jsonb_build_object('title', t, 'category', c, 'minutes', coalesce(_site_text(p->>'minutes', 40, 'الوقت'), ''), 'ingredients', ings, 'steps', steps, 'products', prods, 'image', _site_img(p->>'image'));
end $$;

-- p_id فاضي = وصفة جديدة. p_slug = رقم وصفة أصلية (r01) أول مرة تتعدل، أو رقم من الواجهة (n + 12) عشان إعادة المحاولة ما تكررش الوصفة
create or replace function public.app_site_recipe_save(p_id uuid, p_slug text, p jsonb, p_publish boolean default false) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare d jsonb; r site_recipes; rid uuid := p_id;
begin
  perform _site_need();
  d := _site_recipe(p);
  if rid is null and p_slug ~ '^(r[0-9]{2}|n[0-9a-f]{12})$' then select id into rid from site_recipes where slug = p_slug; end if;
  if rid is null then
    insert into site_recipes(slug, title, category, minutes, ingredients, steps, products, image, status, updated_by, published_at)
    values (case when p_slug ~ '^(r[0-9]{2}|n[0-9a-f]{12})$' then p_slug else 'n' || substr(replace(gen_random_uuid()::text,'-',''), 1, 12) end, d->>'title', d->>'category', d->>'minutes', d->'ingredients', d->'steps', d->'products', d->>'image',
      case when p_publish then 'published' else 'draft' end, auth.uid(), case when p_publish then now() end) returning id into rid;
    return rid;
  end if;
  select * into r from site_recipes where id = rid for update;
  if not found then raise exception 'الوصفة مش موجودة'; end if;
  if p_publish or r.status = 'draft' then
    update site_recipes set title = d->>'title', category = d->>'category', minutes = d->>'minutes', ingredients = d->'ingredients', steps = d->'steps', products = d->'products', image = d->>'image',
      status = case when p_publish then 'published' else 'draft' end, draft = null, updated_at = now(), updated_by = auth.uid(),
      published_at = case when p_publish then now() else published_at end where id = rid;
  else
    update site_recipes set draft = d || jsonb_build_object('slug', r.slug), updated_at = now(), updated_by = auth.uid() where id = rid;
  end if;
  return rid;
end $$;

-- hide: بتستخبى من الزوار وتفضل محفوظة. discard: المنشور يفضل والمسودة تتلغي. delete: تتمسح
create or replace function public.app_site_recipe_do(p_id uuid, p_what text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  perform _site_need();
  if p_what = 'hide' then update site_recipes set status = 'draft', updated_at = now(), updated_by = auth.uid() where id = p_id;
  elsif p_what = 'discard' then update site_recipes set draft = null, updated_at = now(), updated_by = auth.uid() where id = p_id;
  elsif p_what = 'delete' then delete from site_recipes where id = p_id;
  else raise exception 'طلب مش معروف'; end if;
  if not found then raise exception 'الوصفة مش موجودة'; end if;
end $$;

-- ---------- منتج أو عرض جديد: كله يتسجل مرة واحدة أو ما يتسجلش ----------
create or replace function public.app_site_item_create(p jsonb, p_publish boolean default false) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare offer boolean := p->>'type' = 'offer'; c text := btrim(coalesce(p->>'code','')); n text := _site_text(p->>'name', 120, 'الاسم'); s text := _site_text(p->>'size', 60, 'الحجم');
  img text := _site_img(p->>'image'); d text := _site_text(p->>'desc', 1200, 'الوصف'); pr numeric; place text := p->>'place'; nid uuid; skus jsonb;
begin
  perform _site_need();
  if c !~ '^[A-Za-z0-9-]{1,20}$' then raise exception 'الكود أرقام أو حروف إنجليزي بس'; end if;
  if n is null then raise exception 'اكتب الاسم'; end if;
  if coalesce(p->>'price','') !~ '^\d{1,6}(\.\d{1,2})?$' or (p->>'price')::numeric <= 0 then raise exception 'اكتب سعر صحيح أكبر من صفر'; end if;
  pr := (p->>'price')::numeric;
  if exists(select 1 from site_cards where code = c) then raise exception 'الكود ده مستخدم'; end if;
  if offer then
    place := 'bundles';
    if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') not between 1 and 20 then raise exception 'اختار من منتج لـ 20 منتج في العرض'; end if;
    if exists(select 1 from jsonb_array_elements(p->'items') i where coalesce(i->>'qty','') !~ '^[1-9]\d?$') then raise exception 'الكمية من 1 لـ 99'; end if;
    if exists(select 1 from jsonb_array_elements(p->'items') i group by i->>'code' having count(*) > 1) then raise exception 'فيه منتج متكرر في العرض'; end if;
    if exists(select 1 from jsonb_array_elements(p->'items') i join products x on x.code = i->>'code' join bundles b on b.product_id = x.id) then raise exception 'مينفعش عرض جوه عرض'; end if;
    nid := app_site_admin_create_offer(c, n, s, pr, 0, img, p->'items');
    if not p_publish then update products set active = false where id = nid; end if;
    -- مكونات العرض في صفحته: لما كلها من منتجات الموقع وقطعة واحدة من كل منتج
    select jsonb_agg(substr(x.site_sku, 5)::int) into skus from jsonb_array_elements(p->'items') i join products x on x.code = i->>'code'
      having bool_and(coalesce(x.site_sku ~ '^sku-\d{1,6}$', false) and i->>'qty' = '1');
    if skus is not null then insert into site_content(key, kind, label, value, updated_by, published_at) values ('x.comps.' || c, 'text', 'مكونات: ' || n, jsonb_build_object('skus', skus)::text, auth.uid(), now())
      on conflict (key) do update set value = excluded.value, draft = null, updated_at = now(), updated_by = auth.uid(); end if;
  else
    if place is null or place not in ('olive-oil','pantry','spread','honey','nuts','seeds','flour','herbs','sweeteners','spices','natural-oils') then raise exception 'اختار القسم'; end if;
    nid := app_site_admin_create_product(c, n, s, _site_text(p->>'cash_category', 80, 'القسم'), pr, img, p_publish);
  end if;
  insert into site_cards(code, category, sort, active) values (c, place, 500, p_publish);
  if d is not null then insert into site_content(key, kind, label, value, updated_by, published_at) values ('x.product.' || c, 'text', n, jsonb_build_object('desc', d)::text, auth.uid(), now())
    on conflict (key) do update set value = excluded.value, draft = null, updated_at = now(), updated_by = auth.uid(); end if;
  return nid;
end $$;

-- ظهور منتج مضاف من هنا في الموقع. الإخفاء ما بيوقفش بيعه في الكاشير
create or replace function public.app_site_item_show(p_code text, p_on boolean) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  perform _site_need();
  update site_cards set active = p_on, updated_at = now() where code = p_code;
  if not found then raise exception 'المنتج مش موجود في الموقع'; end if;
  if p_on then update products set active = true where code = p_code; end if;
end $$;

-- نشر المختار من المسودات مرة واحدة
create or replace function public.app_site_publish(p_content text[] default '{}', p_recipes uuid[] default '{}', p_items text[] default '{}') returns integer
language plpgsql security definer set search_path to 'public' as $$
declare n int := 0; r record; c text;
begin
  perform _site_need();
  for r in select key, kind, draft from site_content where key = any(p_content) and draft is not null order by key for update loop
    update site_content set value = _site_content_check(r.key, r.kind, r.draft), draft = null, published_at = now(), updated_by = auth.uid() where key = r.key; n := n + 1;
  end loop;
  for r in select * from site_recipes where id = any(p_recipes) order by id loop
    perform app_site_recipe_save(r.id, null, coalesce(r.draft, to_jsonb(r)), true); n := n + 1;
  end loop;
  foreach c in array coalesce(p_items, '{}') loop perform app_site_item_show(c, true); n := n + 1; end loop;
  return n;
end $$;

-- ---------- آراء العملاء ----------
drop policy if exists site_reviews_site_admin on public.site_reviews;
create policy site_reviews_site_admin on public.site_reviews for select to authenticated using ((select public.is_site_admin()));

create or replace function public.app_site_review_save(p_id uuid, p jsonb, p_active boolean) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare rid uuid := p_id; nm text := _site_text(p->>'name', 80, 'الاسم'); b text := _site_text(p->>'body', 1000, 'الرأي'); i text := _site_img(p->>'image'); st int;
begin
  perform _site_need();
  if b is null and i is null then raise exception 'اكتب الرأي أو ضيف صورته'; end if;
  if i is not null and i !~ '^https://' then raise exception 'الصورة لازم تترفع من هنا'; end if;
  if coalesce(p->>'stars','') ~ '^[1-5]$' then st := (p->>'stars')::int; elsif coalesce(p->>'stars','') <> '' then raise exception 'النجوم من 1 لـ 5'; end if;
  if rid is null then
    insert into site_reviews(product_id, name, body, image, stars, active, created_by) values (nullif(p->>'product_id','')::uuid, nm, b, i, st, coalesce(p_active,false), auth.uid()) returning id into rid;
  else
    -- الرابط اللي متسجل من الكاشير بيفضل زي ما هو
    update site_reviews set product_id = nullif(p->>'product_id','')::uuid, name = nm, body = b, image = i, stars = st, active = coalesce(p_active,false) where id = rid;
    if not found then raise exception 'الرأي مش موجود'; end if;
  end if;
  return rid;
end $$;

create or replace function public.app_site_review_delete(p_id uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  perform _site_need();
  delete from site_reviews where id = p_id;
  if not found then raise exception 'الرأي مش موجود'; end if;
end $$;

-- مخزن الصور: نوع وحجم الملف بيتفحصوا في السيرفر كمان (لو مش متحددين قبل كده)
do $$ begin
  if to_regclass('storage.buckets') is null then return; end if;
  update storage.buckets set file_size_limit = coalesce(file_size_limit, 5242880), allowed_mime_types = coalesce(allowed_mime_types, array['image/webp','image/jpeg','image/png'])
    where id = 'site-media' and (file_size_limit is null or allowed_mime_types is null);
end $$;

-- الصلاحيات: المسجلين بس، والفحص جوه كل دالة. الدوال المساعدة مش بتتنده من بره
do $$ declare f text; begin
  foreach f in array array['app_site_content_save(text,text,text,text,boolean)','app_site_content_discard(text)','app_site_recipe_save(uuid,text,jsonb,boolean)','app_site_recipe_do(uuid,text)',
    'app_site_item_create(jsonb,boolean)','app_site_item_show(text,boolean)','app_site_publish(text[],uuid[],text[])','app_site_review_save(uuid,jsonb,boolean)','app_site_review_delete(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['_site_text(text,int,text)','_site_img(text)','_site_need()','_site_content_check(text,text,text)','_site_recipe(jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
