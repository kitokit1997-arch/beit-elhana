/* Shared sale/online availability. A pending order never reserves or deducts stock. */
const SS = {
  ready: false,
  key: "",
  catalog: [],
  nowOffset: 0,
  last: 0,
  pending: null,
  epoch: 0,
  error: "",
  saving: false,
};
const salesStockKey = () =>
  JSON.stringify([S.me?.user_id, S.loc, S.saleChannel || "branch"]);
function salesOffersAccept(d, key = salesStockKey()) {
  if (key !== salesStockKey() || !Array.isArray(d.catalog)) return;
  SS.catalog = d.catalog;
  SS.key = key;
  SS.nowOffset = Date.parse(d.now) - Date.now() || 0;
}
function salesStockOffer(cart = S.cart, loc = S.loc) {
  if (
    SS.key !== JSON.stringify([S.me?.user_id, loc, S.saleChannel || "branch"])
  )
    return null;
  const now = Date.now() + SS.nowOffset,
    eligible = [];
  for (const c of SS.catalog) {
    if (Date.parse(c.starts_at) > now || Date.parse(c.ends_at) <= now) continue;
    let n = 0,
      sub = 0;
    for (const [id, q] of cart)
      if (!c.product_ids || c.product_ids.includes(id)) {
        n += q;
        sub += q * Number(S.byId.get(id)?.price || 0);
      }
    if (n < Number(c.min_qty) || !(sub > 0)) continue;
    const discount =
      c.discount_kind === "percent"
        ? Math.round(sub * Number(c.discount_value)) / 100
        : c.discount_kind === "amount"
          ? Math.min(sub, Number(c.discount_value))
          : 0;
    eligible.push({ ...c, discount });
  }
  eligible.sort(
    (a, b) =>
      b.discount - a.discount ||
      String(a.created_at).localeCompare(String(b.created_at)) ||
      a.id.localeCompare(b.id),
  );
  return S.campaignID
    ? eligible.find((c) => c.id === S.campaignID) || null
    : eligible[0] || null;
}
const salePriceValid = (p) =>
  !!p &&
  p.active !== false &&
  p.price !== null &&
  p.price !== "" &&
  p.price !== undefined &&
  Number.isFinite(Number(p.price)) &&
  Number(p.price) >= 0;
function salesRequirements(cart = S.cart, gifts = S.gifts, loc = S.loc) {
  const needs = new Map(),
    put = (id, q) => needs.set(id, (needs.get(id) || 0) + q);
  for (const [id, q] of cart) {
    if (isBundle(id))
      for (const c of S.bundles.get(id)) put(c.product_id, q * c.qty);
    else put(id, q);
  }
  for (const [id, q] of gifts) put(id, q);
  const offer = salesStockOffer(cart, loc);
  if (offer?.discount_kind === "gift")
    put(offer.gift_product_id, Number(offer.gift_qty));
  return needs;
}
function saleBasketProblem(cart = S.cart, gifts = S.gifts, loc = S.loc) {
  for (const [id, q] of cart) {
    const p = S.byId.get(id);
    if (!salePriceValid(p))
      return "الصنف غير متاح أو سعر بيعه غير مسجل: " + (p?.name || id);
    if (!Number.isInteger(q) || q <= 0 || q > 999999)
      return "راجع كمية " + p.name;
    if (isBundle(id) && !S.bundles.get(id).length)
      return "العرض بدون مكونات: " + p.name;
  }
  const offer = salesStockOffer(cart, loc);
  if (
    [...gifts.values()].reduce((n, q) => n + q, 0) +
      (offer?.discount_kind === "gift" ? Number(offer.gift_qty) : 0) >
    GIFT_MAX
  )
    return "إجمالي الهدايا مع العرض أكثر من " + GIFT_MAX + " قطع";
  for (const [id, q] of salesRequirements(cart, gifts, loc)) {
    const p = S.byId.get(id),
      name = p?.name || id;
    if (!p || p.active === false) return "صنف غير متاح: " + name;
    if (!Number.isInteger(q) || q <= 0) return "راجع كمية " + name;
    if (!hasRow(loc, id))
      return "الرصيد غير مسجل في " + locShort(loc) + ": " + name;
    if (q > getQty(loc, id))
      return (
        "الكمية غير كافية: " +
        name +
        " · المتاح " +
        num(getQty(loc, id)) +
        " · المطلوب مع العروض والهدايا " +
        num(q)
      );
  }
  return "";
}
function saleAddState(id, gift = false) {
  if((gift&&!canEdit("sell")&&!canAct("online_add"))||(!gift&&!(onlineCart()?canAct("online_add"):canAct("sale_add"))))return{ok:false,reason:"غير مسموح بتسجيل هذا المصدر"};
  if (!SS.ready || SS.key !== salesStockKey() || SS.error)
    return { ok: false, reason: SS.error || "جاري تحديث الأرصدة والعروض" };
  const cart = new Map(S.cart),
    gifts = new Map(S.gifts),
    p = S.byId.get(id);
  if (gift) {
    if (!p || p.active === false || isBundle(id))
      return { ok: false, reason: "الهدية غير متاحة" };
    gifts.set(id, (gifts.get(id) || 0) + 1);
  } else cart.set(id, (cart.get(id) || 0) + 1);
  const reason = saleBasketProblem(cart, gifts);
  return { ok: !reason, reason };
}
function paintSaleControls() {
  if (S.view !== "sell") return;
  document
    .querySelectorAll("[data-cp],[data-bp],#cartbox [data-p]")
    .forEach((b) => {
      const id = b.dataset.cp || b.dataset.bp || b.dataset.p,
        state = saleAddState(id);
      b.disabled = !state.ok;
      b.title = state.reason;
      b.setAttribute("aria-disabled", String(!state.ok));
    });
  document.querySelectorAll("#pl .prow").forEach((row) => {
    const id = row.dataset.id,
      state = saleAddState(id),
      main = row.querySelector("[data-pick]"),
      av = row.querySelector(".pav");
    if (main) {
      main.disabled = !state.ok;
      main.title = state.reason;
      main.setAttribute("aria-disabled", String(!state.ok));
    }
    row.classList.toggle("out", !state.ok);
    if (av) {
      const q = freeQty(id);
      av.textContent =
        q === null
          ? "الرصيد غير مسجل"
          : q <= 0
            ? getQty(S.loc, id) <= 0
              ? "خلص"
              : "الكمية المتاحة كلها داخل السلة والهدايا"
            : "متبقي للإضافة " + num(q);
      av.classList.toggle("z", q !== null && q <= 0);
    }
  });
  const info = document.querySelector("#salesstockinfo");
  if (info)
    info.textContent =
      SS.error ||
      (!SS.ready || SS.key !== salesStockKey()
        ? "بنحدث الأرصدة والعروض…"
        : "رصيد " +
          locShort(S.loc) +
          " · آخر تحديث " +
          new Date(SS.last).toLocaleTimeString("ar-EG-u-nu-latn", {
            timeZone: "Africa/Cairo",
            hour: "2-digit",
            minute: "2-digit",
          }) +
          " · الطلب لا يحجز كمية قبل الصرف");
}
async function salesStockSync(force = false) {
  if (
    !S.me ||
    S.view !== "sell" ||
    document.hidden ||
    (!force && (saleBusy || SS.saving))
  )
    return false;
  const key = salesStockKey();
  if (SS.key !== key) SS.ready = false;
  if (SS.pending) {
    if (SS.pending.key === key) {
      const done = await SS.pending.promise;
      if (!force || done) return done;
      return salesStockSync(true);
    }
  }
  if (!force && SS.ready && SS.key === key && Date.now() - SS.last < 10000)
    return true;
  const epoch = ++SS.epoch,
    who = S.me.user_id,
    loc = S.loc,
    channel = S.saleChannel || "branch";
  const promise = (async () => {
    try {
      const [stock, prods, buns, bits, quote] = await Promise.all(
        [
          () =>
            fetchAll(() =>
              sb.from("stock").select("location_id,product_id,qty"),
            ),
          () =>
            fetchAll(() =>
              sb
                .from("products")
                .select("id,code,name,size_label,category,price,image,active")
                .eq("active", true)
                .order("code"),
            ),
          () => rows(sb.from("bundles").select("*")),
          () => rows(sb.from("bundle_items").select("*")),
          () =>
            sb.rpc("app_branch_offer_quote", {
              p_location: loc,
              p_items: [...S.cart].map(([product_id, qty]) => ({
                product_id,
                qty,
              })),
              p_channel: channel,
              p_campaign: null,
            }),
        ].map((read) => Promise.resolve().then(read)),
      );
      if (quote.error) throw new Error(quote.error.message);
      if (!Array.isArray(quote.data?.catalog))
        throw new Error("تحديث الأرصدة يحتاج النسخة الجديدة؛ حدّث الصفحة");
      if (
        S.me?.user_id !== who ||
        epoch !== SS.epoch ||
        key !== salesStockKey() ||
        (!force && (saleBusy || SS.saving))
      )
        return false;
      const old = S.byId;
      setCatalog({ locs: S.locs, prods, buns, bits });
      for (const id of new Set([...S.cart.keys(), ...S.gifts.keys()]))
        if (!S.byId.has(id) && old.has(id))
          S.byId.set(id, { ...old.get(id), active: false });
      S.stock = new Map(
        stock.map((x) => [x.location_id + "|" + x.product_id, x.qty]),
      );
      salesOffersAccept(quote.data, key);
      SS.last = Date.now();
      SS.error = "";
      SS.ready = true;
      if (
        S.view === "sell" &&
        typeof sellPl !== "undefined" &&
        sellPl &&
        document.querySelector("#pl")
      )
        sellPl.redraw();
      paintSteps();
      return true;
    } catch (e) {
      if (
        S.me?.user_id === who &&
        epoch === SS.epoch &&
        key === salesStockKey()
      ) {
        SS.ready = false;
        SS.error =
          "تعذر تحديث الرصيد؛ اضغط تحديث الرصيد قبل الإضافة أو التسجيل";
        paintSteps();
      }
      if (force) throw e;
      return false;
    }
  })();
  SS.pending = { key, epoch, promise };
  try {
    return await promise;
  } finally {
    if (SS.pending?.epoch === epoch) SS.pending = null;
  }
}
async function salesPreflight() {
  if (!(await salesStockSync(true)))
    throw new Error("تعذر التحقق من رصيد المكان المختار");
  const problem = saleBasketProblem();
  if (problem) throw new Error(problem);
}
function salesStockReset() {
  SS.epoch++;
  Object.assign(SS, {
    ready: false,
    key: "",
    catalog: [],
    last: 0,
    pending: null,
    error: "",
    saving: false,
  });
}
setInterval(() => salesStockSync(), 15000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) salesStockSync(true).catch(() => {});
});
window.addEventListener("focus", () => salesStockSync(true).catch(() => {}));
