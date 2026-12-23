const budgetNeeds = [
  {id: "breakfast", label: "إفطار", categories: ["honey", "spread"], products: [
    "breakfast", "clover", "citrus", "peanut", "sku-22", "sku-23", "sku-50",
    "sku-56", "sku-57", "sku-62", "sku-65", "sku-66", "dates", "sku-77"
  ]},
  {id: "kitchen", label: "المطبخ والطهي", categories: ["olive-oil", "pantry", "flour", "spices", "sweeteners"], products: [
    "sku-23", "sku-74", "sku-50", "sku-52", "sku-54", "sku-56", "sku-57"
  ]},
  {id: "snacks", label: "سناكس", categories: ["nuts"], products: [
    "dates", "sku-65", "sku-66", "peanut", "sku-22", "sku-77"
  ]},
  {id: "lunchbox", label: "لانش بوكس", categories: ["spread", "nuts", "flour"], products: [
    "dates", "sku-65", "sku-66", "peanut", "sku-22", "sku-21", "sku-77"
  ]},
  {id: "hosting", label: "ضيافة وعزومات", categories: ["honey", "nuts", "spread"], products: [
    "breakfast", "clover", "citrus", "dates", "sku-65", "sku-66", "peanut", "sku-23"
  ]},
  {id: "variety", label: "تشكيلة متنوعة", categories: [], products: products.map(product => product.id)},
];

const budgetInput = get("budget-amount");
const budgetSize = get("budget-size");
const budgetLines = get("budget-lines");
const budgetFeedback = get("budget-feedback");
const budgetAddChoice = get("budget-add-choice-select");
const budgetAddItem = get("budget-add-item");
const budgetAddCart = get("budget-add-cart");
const budgetReset = get("budget-reset");
const excludeProduct = get("budget-exclude-product");
const excludedProducts = new Set();
const budgetPrice = ({option}) => Math.round(option[1] * 100);
const totalBudgetPrice = items => items.reduce((sum, item) => sum + budgetPrice(item), 0);
const budgetCeiling = () => Math.round(budgetLimit * 1.1);
const choiceKey = ({product, option}) => skuFor(product, option);
const checkedValues = id => [...get(id).querySelectorAll("input:checked")].map(input => input.value);
let budgetLimit = null;
let budgetChoices = [];
let budgetItems = [];
let budgetEdited = false;
let budgetUncovered = [];

function parseBudget(raw) {
  const value = raw.trim().replace(/[٠-٩]/g, digit => String(digits.indexOf(digit)))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776))
    .replace(/٫/g, ".").replace(/٬/g, ",");
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)) return null;
  const amount = Math.round(Number(value.replace(/,/g, "")) * 100);
  return amount > 0 && Number.isSafeInteger(amount) ? amount : null;
}

function forNeed(product, need) {
  return need.products.includes(product.id) || need.categories.includes(product.category) ||
    (need.id === "breakfast" && Boolean(product.components));
}

function budgetEligible(product, excludedCategories) {
  const isExcluded = item => excludedProducts.has(item.id) || excludedCategories.has(item.category);
  if (isExcluded(product)) return false;
  const components = product.id === "breakfast" ? [65, 21, 33, 80] : product.components ?? [];
  return components.every(sku => !isExcluded(variants.get("sku-" + sku).product));
}

function budgetMask(product, needs) {
  return needs.reduce((mask, need, index) => forNeed(product, need) ? mask | (1 << index) : mask, 0);
}

function chooseBudgetItems(candidates, needs, limit, sizePreference) {
  const groups = new Map();
  for (const item of candidates) {
    const options = groups.get(item.product.id) ?? [];
    options.push(item);
    groups.set(item.product.id, options);
  }
  const baselines = [...groups.values()].map(options => options.reduce((best, item) =>
    budgetPrice(item) < budgetPrice(best) ? item : best));
  const masks = new Map(baselines.map(item => [item.product.id, budgetMask(item.product, needs)]));
  const coverage = new Map([[0, {cost: 0, items: []}]]);
  // Reserve the cheapest combination that covers as many selected needs as possible.
  for (const item of baselines) {
    for (const [mask, state] of [...coverage]) {
      const next = mask | masks.get(item.product.id);
      const cost = state.cost + budgetPrice(item);
      if (next === mask || cost > limit || cost >= (coverage.get(next)?.cost ?? Infinity)) continue;
      coverage.set(next, {cost, items: [...state.items, item]});
    }
  }
  const countBits = mask => mask.toString(2).replace(/0/g, "").length;
  const [, seed] = [...coverage].sort(([a, x], [b, y]) => countBits(b) - countBits(a) || x.cost - y.cost)[0];
  const items = [...seed.items];
  let remaining = limit - seed.cost;

  const usedProducts = new Set(items.map(item => item.product.id));
  const usedCategories = new Set(items.map(item => item.product.category));
  while (items.length < 4) {
    const next = baselines
      .filter(item => !usedProducts.has(item.product.id) && budgetPrice(item) <= remaining)
      .sort((a, b) => Number(usedCategories.has(a.product.category)) - Number(usedCategories.has(b.product.category)) ||
        budgetPrice(a) - budgetPrice(b))[0];
    if (!next) break;
    items.push(next);
    usedProducts.add(next.product.id);
    usedCategories.add(next.product.category);
    remaining -= budgetPrice(next);
  }
  if (!sizePreference) return items;
  return items.map(item => {
    // Each product's comparable pack sizes are in a single unit or provide a gram weight.
    const size = ({option}) => option[2] ?? Number(searchTokens(option[0])[0]) *
      (option[0].includes("لتر") || option[0].includes("كجم") ? 1000 : 1);
    const direction = sizePreference === "large" ? -1 : 1;
    const replacement = groups.get(item.product.id)
      .filter(candidate => budgetPrice(candidate) <= remaining + budgetPrice(item))
      .sort((a, b) => direction * (size(a) - size(b)) || budgetPrice(a) - budgetPrice(b))[0];
    remaining += budgetPrice(item) - budgetPrice(replacement);
    return replacement;
  });
}

function renderExcludedProducts() {
  get("budget-excluded-products").innerHTML = [...excludedProducts].map(id => {
    const {name} = catalog.get(id);
    return `<li><button class="secondary" type="button" data-budget-restore="${id}" aria-label="إلغاء استبعاد ${name}">${name} ×</button></li>`;
  }).join("");
  for (const option of excludeProduct.options) option.disabled = excludedProducts.has(option.value);
  const count = excludedProducts.size + checkedValues("budget-excluded-categories").length;
  get("budget-excluded-count").textContent = count ? ` · ${number.format(count)}` : "";
}

function renderBudget() {
  const proposedTotal = totalBudgetPrice(budgetItems);
  const remaining = budgetCeiling() - proposedTotal;
  budgetLines.innerHTML = budgetItems.map(item => {
    const {product, option} = item;
    const key = choiceKey(item);
    const eligibleSizes = product.options.filter(candidate => candidate === option ||
      Math.round(candidate[1] * 100) <= remaining + budgetPrice(item));
    return `<li class="budget-item">
      <div><strong>${product.name}</strong><small>${option[0]} · ${money(option[1])}</small>
        ${eligibleSizes.length > 1 ? `<select data-budget-size="${key}" aria-label="تغيير حجم ${product.name}">
          ${eligibleSizes.map(candidate => `<option value="${skuFor(product, candidate)}"${candidate === option ? " selected" : ""}>${candidate[0]} · ${money(candidate[1])}</option>`).join("")}
        </select>` : ""}</div>
      <button class="secondary" type="button" data-budget-remove="${key}" aria-label="حذف ${product.name} من التشكيلة">حذف</button>
    </li>`;
  }).join("");

  const used = new Set(budgetItems.map(item => item.product.id));
  const addable = budgetChoices.filter(item => !used.has(item.product.id) && budgetPrice(item) <= remaining);
  get("budget-add-choice").hidden = !addable.length;
  budgetAddChoice.replaceChildren(new Option("اختر منتجًا", ""));
  for (const item of addable) {
    budgetAddChoice.add(new Option(`${item.product.name} · ${item.option[0]} · ${money(item.option[1])}`, choiceKey(item)));
  }
  budgetAddItem.disabled = true;
  get("budget-totals").hidden = budgetLimit === null;
  get("budget-requested").textContent = money(budgetLimit / 100);
  get("budget-total").textContent = money(proposedTotal / 100);
  get("budget-remaining").textContent = proposedTotal > budgetLimit
    ? `زيادة تقريبية ${money((proposedTotal - budgetLimit) / 100)}`
    : money((budgetLimit - proposedTotal) / 100);
  get("budget-remaining-label").textContent = proposedTotal > budgetLimit ? "الفرق عن ميزانيتك" : "المتبقي من ميزانيتك";
  budgetAddCart.hidden = !budgetItems.length;
  budgetReset.hidden = !budgetEdited;

  if (budgetLimit === null) {
    budgetFeedback.textContent = budgetInput.value.trim()
      ? "اكتب ميزانية أكبر من صفر بالجنيه." : "اكتب الميزانية لتظهر التشكيلة هنا.";
  } else if (!checkedValues("budget-needs").length) {
    budgetFeedback.textContent = "اختر نوع الطلب لنكوّن لك التشكيلة المناسبة.";
  } else if (!budgetItems.length && !addable.length) {
    const minimum = Math.min(...budgetChoices.map(budgetPrice));
    budgetFeedback.textContent = Number.isFinite(minimum)
      ? `أقل عبوة تناسب اختياراتك سعرها ${money(minimum / 100)}`
      : "لا توجد منتجات مطابقة. جرّب تغيير الاحتياجات أو الاستبعادات.";
  } else if (budgetUncovered.length) {
    budgetFeedback.textContent = `الاحتياجات التي لا يوجد لها اقتراح هي ${budgetUncovered.map(need => need.label).join("، ")}.`;
  } else {
    budgetFeedback.textContent = proposedTotal > budgetLimit
      ? `اقتراح قريب من ميزانيتك: زدناها بنحو ${money((proposedTotal - budgetLimit) / 100)}. يمكنك تعديل التشكيلة أو حذف أي منتج.`
      : (budgetItems.length ? "" : "اختر عبوات أخرى تناسب الميزانية.");
  }
  budgetFeedback.hidden = !budgetFeedback.textContent;
}

function checkBudgetCoverage() {
  const selected = checkedValues("budget-needs");
  budgetUncovered = budgetNeeds.filter(need => selected.includes(need.id) &&
    !budgetItems.some(item => forNeed(item.product, need)));
}

function refreshBudget() {
  budgetLimit = parseBudget(budgetInput.value);
  budgetInput.setAttribute("aria-invalid", String(budgetLimit === null && Boolean(budgetInput.value.trim())));
  const selected = checkedValues("budget-needs");
  const needs = budgetNeeds.filter(need => selected.includes(need.id));
  const excludedCategories = new Set(checkedValues("budget-excluded-categories"));
  budgetChoices = budgetLimit === null || !needs.length ? [] : [...variants.values()]
    .filter(({product}) => needs.some(need => forNeed(product, need)) && budgetEligible(product, excludedCategories));
  budgetItems = budgetLimit === null || !needs.length ? [] : chooseBudgetItems(budgetChoices, needs, budgetCeiling(), budgetSize.value);
  budgetEdited = false;
  checkBudgetCoverage();
  renderExcludedProducts();
  renderBudget();
}

function editBudget(nextItems) {
  if (totalBudgetPrice(nextItems) > budgetCeiling()) return;
  budgetItems = nextItems;
  budgetEdited = true;
  checkBudgetCoverage();
  renderBudget();
}

function renderBudgetCheckboxes(id, choices) {
  get(id).innerHTML = choices.map(([value, label]) =>
    `<label><input type="checkbox" value="${value}"> ${label}</label>`).join("");
  get(id).addEventListener("change", refreshBudget);
}

renderBudgetCheckboxes("budget-needs", budgetNeeds.map(({id, label}) => [id, label]));
renderBudgetCheckboxes("budget-excluded-categories", categories);
excludeProduct.add(new Option("اختر منتجًا للاستبعاد", ""));
for (const product of products) excludeProduct.add(new Option(product.name, product.id));

budgetInput.addEventListener("input", refreshBudget);
budgetSize.addEventListener("change", refreshBudget);
budgetReset.addEventListener("click", () => {
  refreshBudget();
  (budgetAddCart.hidden ? budgetInput : budgetAddCart).focus();
});
excludeProduct.addEventListener("change", () => {
  if (!excludeProduct.value) return;
  excludedProducts.add(excludeProduct.value);
  excludeProduct.value = "";
  refreshBudget();
});
get("budget-excluded-products").addEventListener("click", event => {
  const id = event.target.closest("[data-budget-restore]")?.dataset.budgetRestore;
  if (!id) return;
  excludedProducts.delete(id);
  refreshBudget();
  excludeProduct.focus();
});
budgetLines.addEventListener("click", event => {
  const key = event.target.closest("[data-budget-remove]")?.dataset.budgetRemove;
  if (!key) return;
  editBudget(budgetItems.filter(item => choiceKey(item) !== key));
  (budgetLines.querySelector("button") ?? budgetReset).focus();
});
budgetLines.addEventListener("change", event => {
  const {budgetSize: key} = event.target.dataset;
  const replacement = variants.get(event.target.value);
  if (!key || !replacement || replacement.product !== variants.get(key)?.product) return;
  editBudget(budgetItems.map(item => choiceKey(item) === key ? replacement : item));
  budgetLines.querySelector(`[data-budget-size="${choiceKey(replacement)}"]`)?.focus();
});
budgetAddChoice.addEventListener("change", () => { budgetAddItem.disabled = !budgetAddChoice.value; });
budgetAddItem.addEventListener("click", () => {
  const item = budgetChoices.find(candidate => choiceKey(candidate) === budgetAddChoice.value);
  if (!item || budgetItems.some(candidate => candidate.product === item.product)) return;
  editBudget([...budgetItems, item]);
  (get("budget-add-choice").hidden ? budgetAddCart : budgetAddChoice).focus();
});
budgetAddCart.addEventListener("click", () => {
  if (!budgetItems.length || totalBudgetPrice(budgetItems) > budgetCeiling()) return;
  if (addCartSelection(budgetItems.map(choiceKey))) {
    get("budget-dialog").close();
    openCart();
  } else {
    budgetFeedback.hidden = false;
    budgetFeedback.textContent = "وصلت إحدى العبوات إلى الحد الأقصى في السلة. عدّل الكمية قبل إضافة التشكيلة.";
  }
});

refreshBudget();
