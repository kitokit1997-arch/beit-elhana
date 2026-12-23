-- غلطة العروض: تعديل/حذف فاتورة وإلغاء مرتجع بيحركوا مكونات العرض زي ما اتباعت، مش العرض نفسه.
-- بيتشغّل بعد 2026-12-26-2-manager-discounts.sql، وينفع يتشغّل أكتر من مرة. مفيش رصيد ولا حركة قديمة بتتغير.

-- مكونات العرض وقت البيع (للقطعة الواحدة من العرض)
create table if not exists public.sale_item_parts (
  sale_id uuid not null, bundle_id uuid not null, product_id uuid not null references public.products(id), qty int not null check (qty > 0),
  primary key (sale_id, bundle_id, product_id),
  foreign key (sale_id, bundle_id) references public.sale_items(sale_id, product_id) on delete cascade);
alter table public.sale_item_parts enable row level security;
revoke all on public.sale_item_parts from public, anon, authenticated;

create or replace function public.trg_sale_item_parts() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  insert into sale_item_parts(sale_id, bundle_id, product_id, qty)
    select new.sale_id, new.product_id, product_id, qty from bundle_items where bundle_id = new.product_id;
  return null;
end $$;
drop trigger if exists t_sale_item_parts on public.sale_items;
create trigger t_sale_item_parts after insert on public.sale_items for each row execute function public.trg_sale_item_parts();

-- الفواتير القديمة: من الحركات المسجلة لو الفاتورة فيها عرض واحد وحركاته واضحة، وإلا من مكونات العرض الحالية.
-- orig = الكمية وقت البيع (التعديل القديم كان بيحرك العرض نفسه). العرض اللي اتباع كصنف عادي بيتساب
with b as (select si.sale_id, si.product_id bid, count(*) over (partition by si.sale_id) n,
    si.qty + coalesce((select sum(m.qty) from movements m where m.ref = si.sale_id and m.kind = 'adjust' and m.product_id = si.product_id),0) orig
  from sale_items si join bundles on bundles.product_id = si.product_id
  where not exists(select 1 from sale_item_parts x where x.sale_id = si.sale_id and x.bundle_id = si.product_id)
    and not exists(select 1 from movements m where m.ref = si.sale_id and m.kind = 'sale' and m.product_id = si.product_id)),
mv as (select b.sale_id, b.bid, m.product_id, -sum(m.qty) q, b.orig from b join movements m on m.ref = b.sale_id and m.kind = 'sale' and m.note like 'عرض%'
  where b.n = 1 and b.orig > 0 group by 1,2,3,5),
ok as (select sale_id, bid from mv group by 1,2 having bool_and(q > 0 and q % orig = 0))
insert into public.sale_item_parts(sale_id, bundle_id, product_id, qty)
select mv.sale_id, mv.bid, mv.product_id, (mv.q / mv.orig)::int from mv join ok using (sale_id, bid)
union all
select b.sale_id, b.bid, bi.product_id, bi.qty from b join bundle_items bi on bi.bundle_id = b.bid where not exists(select 1 from ok where ok.sale_id = b.sale_id and ok.bid = b.bid);

-- الأصناف اللي بتتحرك فعلًا مع قطعة واحدة من صنف في الفاتورة
create or replace function public._sale_parts(p_sale uuid, p_product uuid) returns table(product_id uuid, qty int)
language sql stable security definer set search_path to 'public' as $$
  with p as (select x.product_id, x.qty from sale_item_parts x where x.sale_id = p_sale and x.bundle_id = p_product)
  select * from p
  union all
  select p_product, 1 where not exists(select 1 from p) and (not exists(select 1 from bundles b where b.product_id = p_product)
    or exists(select 1 from movements m where m.ref = p_sale and m.kind = 'sale' and m.product_id = p_product))
$$;

create or replace function public._sale_move(p_loc text, p_sale uuid, p_product uuid, p_units int, p_note text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare x record;
begin
  for x in select * from _sale_parts(p_sale, p_product) loop
    perform _move(p_loc, x.product_id, p_units * x.qty, 'adjust', p_sale, p_note, false, null);
  end loop;
end $$;

-- بيعكس صافي الحركات المسجلة على مستند (فاتورة أو مرتجع). false لو مفيش حركات متسجلة
-- p_clamp: مايسحبش أكتر من الرصيد (آثار التعديل القديم اللي كان بيزود رصيد العرض نفسه)
create or replace function public._undo_moves(p_ref uuid, p_note text, p_clamp boolean) returns boolean
language plpgsql security definer set search_path to 'public' as $$
declare x record; d int;
begin
  if not exists(select 1 from movements where ref = p_ref) then return false; end if;
  for x in select location_id l, product_id p, -sum(qty)::int q from movements where ref = p_ref group by 1,2 having sum(qty) <> 0 order by 2 loop
    d := x.q;
    if p_clamp and d < 0 then d := greatest(d, -coalesce((select qty from stock where location_id = x.l and product_id = x.p for update),0)); end if;
    if d <> 0 then perform _move(x.l, x.p, d, 'adjust', p_ref, p_note, false, null); end if;
  end loop;
  return true;
end $$;

create or replace function public.app_sale_delete(p_sale uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare loc text; tot numeric; it record;
begin
  perform need('rep',3);
  select location_id, total into loc, tot from sales where id=p_sale for update;
  if loc is null then raise exception 'الفاتورة مش موجودة'; end if;
  perform need_loc(loc);
  if not _undo_moves(p_sale, 'حذف فاتورة', true) then
    for it in select * from sale_items where sale_id=p_sale loop
      perform _sale_move(loc, p_sale, it.product_id, it.qty, 'حذف فاتورة');
    end loop;
  end if;
  delete from sale_items where sale_id=p_sale;
  delete from movements where ref=p_sale and kind='sale';
  delete from sales where id=p_sale;
  perform _notify('sale_edit','حذف فاتورة', my_name()||' مسح فاتورة '||upper(right(p_sale::text,6))||' بقيمة '||round(coalesce(tot,0),2)||' ج.م', p_sale, loc, null);
end $$;

create or replace function public._sale_item_edit(p_sale uuid, p_loc text, p_product uuid, p_new_product uuid, p_qty integer, p_price numeric) returns void
language plpgsql security definer set search_path to 'public' as $$
declare oq int; np uuid := coalesce(p_new_product,p_product); nq int; pr numeric := coalesce(p_price,0);
begin
  select qty into oq from sale_items where sale_id=p_sale and product_id=p_product;
  if oq is null then raise exception 'الصنف مش في الفاتورة'; end if;
  nq := greatest(coalesce(p_qty,oq),0);
  -- الحركة قبل المسح: مكونات العرض المسجلة بتتمسح مع سطره
  if nq=0 then
    perform _sale_move(p_loc,p_sale,p_product,oq,'تعديل فاتورة: حذف صنف');
    delete from sale_items where sale_id=p_sale and product_id=p_product;
  elsif np=p_product then
    update sale_items set qty=nq, price=pr where sale_id=p_sale and product_id=p_product;
    if nq<>oq then perform _sale_move(p_loc,p_sale,p_product,oq-nq,'تعديل فاتورة'); end if;
  else
    perform _sale_move(p_loc,p_sale,p_product,oq,'تعديل فاتورة: تغيير صنف');
    delete from sale_items where sale_id=p_sale and product_id=p_product;
    insert into sale_items(sale_id,product_id,qty,price) values (p_sale,np,nq,pr)
      on conflict (sale_id,product_id) do update set qty=sale_items.qty+excluded.qty, price=excluded.price;
    perform _sale_move(p_loc,p_sale,np,-nq,'تعديل فاتورة: تغيير صنف');
  end if;
end $$;

create or replace function public.app_sale_item_set(p_sale uuid, p_product uuid, p_new_product uuid, p_qty integer, p_price numeric) returns void
language plpgsql security definer set search_path to 'public' as $$
declare loc text;
begin
  perform need('rep',2);
  select location_id into loc from sales where id=p_sale for update;
  if loc is null then raise exception 'الفاتورة مش موجودة'; end if;
  perform need_loc(loc);
  perform _sale_item_edit(p_sale, loc, p_product, p_new_product, p_qty, p_price);
  update sales set total=(select coalesce(sum(qty*price),0) from sale_items where sale_id=p_sale) where id=p_sale;
  perform _notify_sale_edit(p_sale, loc);
end $$;

create or replace function public.app_sale_item_set_disc(p_sale uuid, p_product uuid, p_new_product uuid, p_qty integer, p_price numeric) returns void
language plpgsql security definer set search_path to 'public' as $$
declare s sales; sub numeric; dn numeric; k numeric;
begin
  perform need('rep',2);
  select * into s from sales where id=p_sale for update;
  if not found then raise exception 'الفاتورة مش موجودة'; end if;
  perform need_loc(s.location_id);
  perform _sale_item_edit(p_sale, s.location_id, p_product, p_new_product, p_qty, p_price);
  select coalesce(sum(qty*price),0) into sub from sale_items where sale_id=p_sale;
  dn := round(sub*coalesce(s.discount_pct,0)/100.0,2);
  -- أجزاء الخصم بتتعدل بنفس نسبتها، عشان مصدر الخصم في التقفيلة يفضل مجموعه مظبوط
  k := case when s.discount_amount > 0 then dn / s.discount_amount else 0 end;
  update sales set subtotal=sub, discount_amount=dn, total=sub-dn,
    mgr_discount = case when disc_source = 'manager' then dn else 0 end,
    level_discount = case when disc_source = 'level' then dn when disc_source is null then least(round(level_discount*k,2),dn) else 0 end,
    code_discount = case when disc_source = 'code' then dn when disc_source is null then least(round(code_discount*k,2),dn) else 0 end
    where id=p_sale;
  perform _notify_sale_edit(p_sale, s.location_id);
end $$;

create or replace function public.app_return_cancel(p_return uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare r returns; it record;
begin
  perform need('review',2);
  select * into r from returns where id = p_return for update;
  if not found then raise exception 'المرتجع مش موجود'; end if;
  perform need_loc(r.location_id);
  if r.status <> 'posted' then raise exception 'المرتجع ملغي بالفعل'; end if;
  if not _undo_moves(p_return, 'إلغاء مرتجع', false) then
    for it in select x.product_id, x.qty * ri.qty q from return_items ri, _sale_parts(r.sale_id, ri.product_id) x where ri.return_id = p_return loop
      perform _move(r.location_id, it.product_id, -it.q, 'adjust', p_return, 'إلغاء مرتجع', false, null);
    end loop;
  end if;
  update returns set status = 'canceled' where id = p_return;
  perform _notify('return_canceled','إلغاء مرتجع','اتلغى مرتجع بقيمة ' || round(coalesce(r.total,0),2), p_return, r.location_id, null);
end $$;

-- المرتجع كمان بيرجّع المكونات زي ما اتباعت
do $$ declare s text; f record; begin
  s := pg_get_functiondef('public.app_return_add(uuid,jsonb,text,uuid)'::regprocedure);
  if strpos(s, '_sale_parts') = 0 then
    if strpos(s, 'from bundle_items where bundle_id = pid') = 0 then raise exception 'الدالة app_return_add اتغيرت'; end if;
    execute replace(s, 'from bundle_items where bundle_id = pid', 'from _sale_parts(p_sale, pid)');
  end if;
  for f in select oid::regprocedure p, proname n from pg_proc where pronamespace = 'public'::regnamespace and proname in ('trg_sale_item_parts','_sale_parts','_sale_move','_undo_moves',
      '_sale_item_edit','app_sale_delete','app_sale_item_set','app_sale_item_set_disc','app_return_cancel','app_return_add') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.p);
    if f.n ~ '^app_' then execute format('grant execute on function %s to authenticated', f.p); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
