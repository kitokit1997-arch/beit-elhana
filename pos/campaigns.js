/* Server-selected branch offers use the existing highest-discount rule. */
const CAMP = {
  sig: "",
  pending: "",
  selected: null,
  offers: [],
  until: 0,
  skew: 0,
  timer: 0,
};
const campaignSig = () =>
  JSON.stringify([
    S.loc,
    S.saleChannel || "branch",
    S.campaignID || null,
    [...S.cart].map(([id, qty]) => [
      id,
      qty,
      Number(S.byId.get(id)?.price || 0),
    ]),
  ]);
function campaignCurrent() {
  return CAMP.sig === campaignSig() && Date.now() + CAMP.skew < CAMP.until
    ? CAMP.selected
    : null;
}
function campaignApply(base) {
  const c = campaignCurrent(),
    cut = Number(c?.discount || 0),
    old = base.sub - base.total;
  if (!(cut > old)) return base;
  return {
    ...base,
    total: r2(base.sub - cut),
    src: "campaign_amount",
    rows: [{ t: "عرض " + c.name, v: cut }],
  };
}
function campaignGiftQty() {
  const c = campaignCurrent();
  return c?.discount_kind === "gift" ? Number(c.gift_qty) || 0 : 0;
}
function campaignGiftHtml() {
  const c = campaignCurrent();
  if (c?.discount_kind !== "gift") return "";
  const p = S.byId.get(c.gift_product_id);
  return `<div class="line gline"><span class="nm">هدية العرض: ${esc(p?.name || "منتج")} × ${num(c.gift_qty)}<small class="muted">${esc(c.name)}</small></span></div>`;
}
function queueCampaignQuote() {
  if (!S.me || S.view !== "sell" || !S.cart.size) return;
  const sig = campaignSig();
  if (
    CAMP.pending === sig ||
    (CAMP.sig === sig && Date.now() + CAMP.skew < CAMP.until)
  )
    return;
  clearTimeout(CAMP.timer);
  CAMP.timer = setTimeout(() => campaignQuote(sig), 180);
}
async function campaignQuote(sig) {
  if (sig !== campaignSig() || !S.cart.size) return;
  CAMP.pending = sig;
  try {
    const d = await wfRpc("app_branch_offer_quote", {
      p_location: S.loc,
      p_items: [...S.cart].map(([product_id, qty]) => ({ product_id, qty })),
      p_channel: S.saleChannel || "branch",
      p_campaign: S.campaignID || null,
    });
    if (sig !== campaignSig()) return;
    salesOffersAccept(d);
    CAMP.sig = sig;
    CAMP.selected = d.selected;
    CAMP.offers = d.offers;
    CAMP.skew = Date.parse(d.now) - Date.now();
    CAMP.until = Math.min(
      d.selected ? Date.parse(d.selected.ends_at) : Infinity,
      Date.now() + CAMP.skew + 30000,
    );
    S.srvNum = null;
    drawCart();
    redrawCart();
    campaignPaint();
  } catch (e) {
    if (S.campaignID) {
      S.campaignID = null;
      CAMP.sig = "";
      toast("العرض لم يعد متاحًا؛ بنراجع العروض المؤهلة");
      queueCampaignQuote();
    } else {
      CAMP.sig = sig;
      CAMP.selected = null;
      CAMP.offers = [];
      CAMP.until = Date.now() + CAMP.skew + 10000;
      campaignPaint();
    }
  } finally {
    if (CAMP.pending === sig) CAMP.pending = "";
  }
}
function campaignPaint() {
  const tools = $("#selltools");
  if (!tools) return;
  let h = $("#campaignpick");
  if (!h) {
    h = document.createElement("div");
    h.id = "campaignpick";
    tools.append(h);
  }
  const c = campaignCurrent();
  h.innerHTML = CAMP.offers.length
    ? `<label>عرض الفرع المؤهل<select id="campaignchoice"><option value="">تلقائي — أعلى خصم مؤهل</option>${CAMP.offers.map((c) => `<option value="${c.id}" ${S.campaignID === c.id ? "selected" : ""}>${esc(c.name)} · ${c.discount_kind === "gift" ? "هدية" : money2(c.discount)}</option>`).join("")}</select></label><small class="muted">${c ? "العرض: " + esc(c.name) + ". " : ""}خصم مالي واحد؛ الأكبر بين العرض وخصم المدير والعميل والخصم اليدوي. هدية العرض تظهر في السلة.</small>`
    : "";
  if ($("#campaignchoice"))
    $("#campaignchoice").onchange = (e) => {
      S.campaignID = e.target.value || null;
      S.saleReq = null;
      S.srvNum = null;
      CAMP.sig = "";
      queueCampaignQuote();
      drawCart();
    };
}
setInterval(() => {
  if (!document.hidden && S.view === "sell") queueCampaignQuote();
}, 15000);
