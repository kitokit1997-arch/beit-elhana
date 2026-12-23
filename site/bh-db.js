/* اتصال الموقع بقاعدة بيت الهنا — نفس قاعدة الكاشير (Supabase)
   لا يحتوي أي مفتاح سري: المفتاح العام فقط، وكل الكتابة بتم عن طريق دوال قاعدة البيانات. */
(() => {
const URL = "https://opbhdcrnmbrkdlioamen.supabase.co";
const KEY = "sb_publishable_Rv-hklO-afWz43uoWcFyRw_QMo1dIuZ";
const SESSION_KEY = "bh-session-v1";
const PHONE_DOMAIN = "phone.baytelhana.local";

const norm = v => String(v ?? "")
  .replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
  .replace(/[۰-۹]/g, d => d.charCodeAt(0) - 1776)
  .replace(/[^\d]/g, "")
  .replace(/^20(?=1)/, "0");
const isPhone = v => /^01[0125]\d{8}$/.test(norm(v));
const isEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v ?? "").trim());

let session = null;
try { session = JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch { session = null; }

function setSession(next) {
  session = next || null;
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch {}
  window.dispatchEvent(new CustomEvent("bh-session", {detail: session}));
}

/* الرجوع من رابط الإيميل (تأكيد الحساب أو تغيير كلمة السر): البيانات بتيجي في آخر الرابط، بناخدها ونمسحها منه */
let emailLink = null;
{
  const q = new URLSearchParams(location.hash.slice(1));
  if (q.get("access_token") && /^(recovery|signup)$/.test(q.get("type") || "")) {
    emailLink = {type: q.get("type")};
    setSession({access_token: q.get("access_token"), refresh_token: q.get("refresh_token"), expires_at: Date.now() + (Number(q.get("expires_in")) || 3600) * 1000, email: null, phone: null});
  } else if (q.get("error_code") || q.get("error_description")) emailLink = {type: "error"};
  if (emailLink) history.replaceState(null, "", location.pathname + location.search);
}
const backTo = () => "?redirect_to=" + encodeURIComponent(location.origin + "/");
async function setPassword(password) {
  return call("/auth/v1/user", {method: "PUT", token: await token(), body: {password}});
}

async function call(path, {method = "GET", body, token, headers = {}} = {}) {
  const h = {apikey: KEY, "Content-Type": "application/json", ...headers};
  if (token) h.Authorization = "Bearer " + token;
  const res = await fetch(URL + path, {method, headers: h, body: body === undefined ? undefined : JSON.stringify(body)});
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const msg = (data && (data.msg || data.message || data.error_description || data.error || data.hint)) || ("خطأ " + res.status);
    const err = new Error(msg);
    err.status = res.status;
    err.code = data && data.code;
    throw err;
  }
  return data;
}

async function token() {
  if (!session) return null;
  if (session.expires_at && Date.now() < session.expires_at - 60000) return session.access_token;
  if (!session.refresh_token) { setSession(null); return null; }
  try {
    const data = await call("/auth/v1/token?grant_type=refresh_token", {method: "POST", body: {refresh_token: session.refresh_token}});
    setSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Date.now() + (data.expires_in || 3600) * 1000,
      email: session.email,
      phone: session.phone
    });
    return session.access_token;
  } catch {
    setSession(null);
    return null;
  }
}

const authEmail = identifier => isPhone(identifier) ? norm(identifier) + "@" + PHONE_DOMAIN : String(identifier || "").trim().toLowerCase();

async function signIn(identifier, password) {
  const email = authEmail(identifier);
  const data = await call("/auth/v1/token?grant_type=password", {method: "POST", body: {email, password}});
  const phone = isPhone(identifier) ? norm(identifier) : null;
  setSession({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Date.now() + (data.expires_in || 3600) * 1000,
    email: phone ? null : email,
    phone
  });
  return session;
}

async function signUp(identifier, password, profile) {
  const phone = isPhone(identifier) ? norm(identifier) : null;
  const email = authEmail(identifier);
  const data = await call("/auth/v1/signup" + backTo(), {
    method: "POST",
    body: {email, password, data: {kind: "customer", first: profile?.first || "", second: profile?.second || "", last: profile?.last || "", birth: profile?.birth || "", name: profile?.name || "", phone: phone || profile?.phone || "", gender: profile?.gender || "", address: profile?.address || "", governorate: profile?.governorate || "", join: profile?.join || ""}}
  });
  if (data?.access_token) {
    setSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Date.now() + (data.expires_in || 3600) * 1000,
      email: phone ? null : email,
      phone
    });
    await syncProfile({...profile, phone: phone || profile?.phone});
    return {confirmed: true, session};
  }
  /* إيميل متسجل قبل كده: القاعدة بترجّع مستخدم من غير هوية ومش بتبعت رسالة */
  if (Array.isArray(data?.identities) && !data.identities.length) throw new Error("already registered");
  return {confirmed: false, email};
}

async function signOut() {
  const t = await token();
  if (t) { try { await call("/auth/v1/logout", {method: "POST", token: t}); } catch {} }
  setSession(null);
}

async function recover(identifier) {
  if (!isEmail(identifier)) {
    const err = new Error("اكتب بريدًا إلكترونيًا صحيحًا.");
    err.code = "no_email";
    throw err;
  }
  await call("/auth/v1/recover" + backTo(), {method: "POST", body: {email: String(identifier).trim().toLowerCase()}});
}

async function rpc(name, args, {anon = false} = {}) {
  const t = anon ? null : await token();
  return call("/rest/v1/rpc/" + name, {method: "POST", body: args || {}, token: t});
}

async function select(table, query) {
  const t = await token();
  return call("/rest/v1/" + table + (query ? "?" + query : ""), {token: t});
}

async function syncProfile(profile) {
  const t = await token();
  if (!t) return null;
  return rpc("site_customer_sync", {
    p_name: profile?.name || "",
    p_phone: profile?.phone || "",
    p_email: profile?.email || "",
    p_governorate: profile?.governorate || null,
    p_address: profile?.address || null,
    p_marketing: !!profile?.marketing,
    p_gender: profile?.gender || null,
    p_first: profile?.first || null,
    p_second: profile?.second || null,
    p_last: profile?.last || null,
    p_birth: profile?.birth || null
  });
}

async function user() {
  const t = await token();
  if (!t) return null;
  try { return await call("/auth/v1/user", {token: t}); } catch { return null; }
}

async function account() {
  const t = await token();
  if (!t) return null;
  const rows = await select("customers", "select=name,first_name,second_name,last_name,birth_date,phone,email,governorate,address,gender,points_lifetime,cashback_balance,commission_balance,commission_pending&limit=1");
  return rows && rows[0] ? rows[0] : null;
}

window.bhDb = {
  url: URL, key: KEY, norm, isPhone, isEmail, authEmail,
  signIn, signUp, signOut, recover, setPassword, emailLink: () => emailLink, token, rpc, select, account, syncProfile, user,
  session: () => session,
  signedIn: () => !!session,
  label: () => session ? (session.phone || session.email || "") : "",
  onSession: fn => window.addEventListener("bh-session", () => fn(session()))
};

/* بيانات المتجر العامة (مناطق الشحن، مستويات الكاش باك) */
let configPromise = null;
window.bhConfig = () => {
  if (!configPromise) {
    configPromise = call("/rest/v1/rpc/site_config", {method: "POST", body: {}}).catch(() => null);
  }
  return configPromise;
};
})();
