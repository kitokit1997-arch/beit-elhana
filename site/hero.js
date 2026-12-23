/* هيرو بدّل: منتج عادي باستيكرات "قبل" وولد تعبان ← يلف ← بديل بيت الهنا باستيكرات "بعد" ونفس الولد نشيط.
   بيتبدّل لوحده، والرسومات كلها SVG مكتوبة هنا (من غير ماركات). */
(() => {
const root = document.getElementById("swap-hero");
if (!root || typeof variants === "undefined") return;

/* طلب المالك: المنتج العادي ظاهر ثانيتين، اللفّة حوالي ثانية ونص، وبديل بيت الهنا ظاهر ثانيتين، وبعدين الاتنين اللي بعدهم */
const FRONT_MS = 4000, FLIP_MS = 1400, BACK_MS = 4000;
const motionOK = !matchMedia("(prefers-reduced-motion: reduce)").matches;
let uid = 0;

/* تغميق/تفتيح لون hex */
const tint = (hex, amt) => {
  const n = parseInt(hex.slice(1), 16);
  const f = c => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
  return "#" + [n >> 16, (n >> 8) & 255, n & 255].map(f).map(c => c.toString(16).padStart(2, "0")).join("");
};

/* ===== رسومات المنتجات العادية ===== */
const shapes = {
  bottle: (c, g) => `<path d="M47 8h16v12l11 17v76a11 11 0 0 1-11 11H47a11 11 0 0 1-11-11V37l11-17z" fill="url(#${g}b)"/>
    <rect x="45" y="3" width="20" height="9" rx="2.5" fill="${c.lid}"/><path d="M47 5v5M51 5v5M55 5v5M59 5v5M63 5v5" stroke="${tint(c.lid, -.3)}" stroke-width="1.2"/>
    <path d="M36 58h38v32H36z" fill="url(#${g}l)"/><path d="M38 76c8-7 26-7 34 0" stroke="#fff" stroke-width="3.5" fill="none" opacity=".9" stroke-linecap="round"/>
    <g fill="#fff" opacity=".6"><circle cx="49" cy="44" r="2.2"/><circle cx="58" cy="49" r="1.5"/><circle cx="52" cy="102" r="2.4"/><circle cx="63" cy="97" r="1.5"/><circle cx="46" cy="108" r="1.3"/></g>`,
  bag: (c, g) => `<path d="M24 20l6-7 5 7 5-7 5 7 5-7 5 7 5-7 5 7 5-7 5 7 5-7 6 7-3 90 5 7-6 6H24l-6-6 5-7z" fill="url(#${g}b)"/>
    <path d="M28 26h54M28 106h54" stroke="${tint(c.body, -.25)}" stroke-width="2" stroke-dasharray="3 3" opacity=".6"/>
    <ellipse cx="55" cy="66" rx="24" ry="19" fill="url(#${g}l)"/>
    <g fill="${c.content}" stroke="${tint(c.content, -.35)}" stroke-width="1"><path d="M43 61c4-7 13-7 15 0-4 5-11 5-15 0z"/><path d="M54 72c4-7 13-7 15 0-4 5-11 5-15 0z"/><path d="M41 75c4-6 11-6 13 0-3 4-10 4-13 0z"/></g>`,
  jar: (c, g) => `<rect x="29" y="14" width="52" height="18" rx="6" fill="${c.lid}"/><path d="M31 20h48" stroke="${tint(c.lid, -.2)}" stroke-width="2"/>
    <path d="M33 32h44l6 12v60a11 11 0 0 1-11 11H38a11 11 0 0 1-11-11V44z" fill="url(#${g}b)"/>
    <rect x="27" y="56" width="56" height="32" rx="6" fill="url(#${g}l)"/><circle cx="55" cy="72" r="10" fill="${c.content}"/><circle cx="52" cy="69" r="3" fill="#fff" opacity=".45"/>`,
  bar: (c, g) => `<g transform="rotate(-12 55 64)"><rect x="20" y="38" width="70" height="56" rx="7" fill="url(#${g}b)"/>
    <path d="M20 45a7 7 0 0 1 7-7h25v56H27a7 7 0 0 1-7-7z" fill="url(#${g}l)"/>
    <g fill="${c.content}" stroke="${tint(c.content, -.35)}" stroke-width="1"><rect x="57" y="44" width="13" height="13" rx="2.5"/><rect x="72" y="44" width="13" height="13" rx="2.5"/><rect x="57" y="60" width="13" height="13" rx="2.5"/><rect x="72" y="60" width="13" height="13" rx="2.5"/><rect x="57" y="76" width="13" height="13" rx="2.5"/><rect x="72" y="76" width="13" height="13" rx="2.5"/></g>
    <path d="M58 46h10M73 46h10" stroke="#fff" stroke-width="1.5" opacity=".35"/></g>`,
  box: (c, g) => `<path d="M26 18h56v96H26z" fill="url(#${g}b)"/><path d="M82 18l9 6v96l-9-6z" fill="${tint(c.body, -.3)}"/><path d="M26 18l9-6h56l-9 6z" fill="${tint(c.body, .2)}"/>
    <ellipse cx="54" cy="74" rx="21" ry="15" fill="url(#${g}l)"/>
    <g fill="${c.content}" stroke="${tint(c.content, -.3)}" stroke-width="1"><ellipse cx="47" cy="72" rx="6.5" ry="4.2"/><ellipse cx="57" cy="78" rx="6.5" ry="4.2" transform="rotate(20 57 78)"/><ellipse cx="61" cy="68" rx="5.5" ry="3.6"/></g>
    <rect x="33" y="28" width="42" height="12" rx="6" fill="#fff" opacity=".85"/>`,
  tub: (c, g) => `<path d="M20 46h70l-6 57a11 11 0 0 1-11 9H37a11 11 0 0 1-11-9z" fill="url(#${g}b)"/>
    <rect x="16" y="33" width="78" height="17" rx="7" fill="${c.lid}"/><path d="M20 38h70" stroke="#fff" stroke-width="2" opacity=".5"/>
    <ellipse cx="55" cy="79" rx="19" ry="13" fill="url(#${g}l)"/><path d="M47 80q8-8 16 0" stroke="${c.lid}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  oil: (c, g) => `<rect x="45" y="6" width="20" height="13" rx="3.5" fill="${c.lid}"/><path d="M45 19h20l14 25v66a11 11 0 0 1-11 11H42a11 11 0 0 1-11-11V44z" fill="url(#${g}b)"/>
    <rect x="31" y="62" width="48" height="30" rx="3" fill="url(#${g}l)"/><path d="M50 68c5 7 5 12 0 17-5-5-5-10 0-17z" fill="${c.content}" stroke="${tint(c.label, -.2)}" stroke-width="1"/>
    <path d="M36 100h38" stroke="${tint(c.body, -.2)}" stroke-width="2" opacity=".5"/>`,
  sugar: (c, g) => `<path d="M25 26h60l7 88H18z" fill="url(#${g}b)"/><path d="M25 26l30-13 30 13z" fill="${c.lid}"/><path d="M40 19.500l15-6.500 15 6.500" stroke="#fff" stroke-width="1.5" fill="none" opacity=".5"/>
    <rect x="29" y="56" width="52" height="30" rx="7" fill="url(#${g}l)"/>
    <g fill="#fff" stroke="#9FB0BC" stroke-width="1"><rect x="38" y="64" width="9" height="9" rx="1.5"/><rect x="50" y="64" width="9" height="9" rx="1.5"/><rect x="62" y="64" width="9" height="9" rx="1.5"/></g>`
};
const glyph = (kind, c) => {
  const g = "hg" + (++uid);
  return `<svg class="hero-glyph" viewBox="0 0 110 132" aria-hidden="true" focusable="false"><defs>
    <linearGradient id="${g}b" x1="0" x2="1"><stop offset="0" stop-color="${tint(c.body, -.28)}"/><stop offset=".32" stop-color="${c.body2 ?? c.body}"/><stop offset=".62" stop-color="${c.body}"/><stop offset="1" stop-color="${tint(c.body, -.35)}"/></linearGradient>
    <linearGradient id="${g}l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${tint(c.label, .18)}"/><stop offset="1" stop-color="${tint(c.label, -.12)}"/></linearGradient>
    <linearGradient id="${g}s" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <radialGradient id="${g}d"><stop offset="0" stop-color="#07292A" stop-opacity=".28"/><stop offset="1" stop-color="#07292A" stop-opacity="0"/></radialGradient>
  </defs><ellipse cx="55" cy="124" rx="38" ry="6" fill="url(#${g}d)"/>${shapes[kind](c, g)}<path d="M37 34q-3 36 0 70" stroke="url(#${g}s)" stroke-width="6" stroke-linecap="round" fill="none" opacity=".7"/></svg>`;
};
const looks = {
  "مشروب غازي": {body: "#4A1F14", body2: "#7B3A26", lid: "#C8302C", label: "#C8302C", content: "#fff"},
  "الشيبسي": {body: "#E8B21E", body2: "#F8DA6A", lid: "#C8302C", label: "#D23A2F", content: "#F6D25A"},
  "سبريد الشوكولاتة": {body: "#5A3420", body2: "#8A5434", lid: "#EDE5D6", label: "#F7F1E6", content: "#5A3420"},
  "المارجرين": {body: "#F3D77A", body2: "#FDEDB4", lid: "#E2B53A", label: "#FFFDF4", content: "#fff"},
  "زيت الطبخ المكرر": {body: "#F2C94C", body2: "#FBE59A", lid: "#D9442B", label: "#2E7D32", content: "#F9E08A"},
  "المربى": {body: "#A8202F", body2: "#D94656", lid: "#EDE5D6", label: "#FFF8F0", content: "#D0384A"},
  "الشوكولاتة والبارات": {body: "#4A2617", body2: "#7A4429", lid: "#fff", label: "#6A2C8A", content: "#7B4A2E"},
  "الكورن فليكس": {body: "#E86A1E", body2: "#F8A055", lid: "#C4501A", label: "#FFF2D4", content: "#E8B21E"},
  "البقسماط الجاهز": {body: "#D8B57A", body2: "#F0D6A6", lid: "#B88A4A", label: "#FFFCF4", content: "#C08A45"},
  "المايونيز": {body: "#EFE9D6", body2: "#FFFFFF", lid: "#2B5DAA", label: "#2B5DAA", content: "#F3E6B0"},
  "السكر الأبيض": {body: "#E3E9F0", body2: "#FFFFFF", lid: "#2B5DAA", label: "#2B5DAA", content: "#fff"}
};
const art = item => item.img
  ? `<img class="hero-real" data-src="${item.img}" alt="">`
  : glyph(item.glyph, looks[item.name] ?? looks["مشروب غازي"]);

/* ===== أيقونات الاستيكرات (40×40) ===== */
const O = "#0F3D3E";
const cube = (x, y, s) => `<path d="M${x} ${y}l${s} -${s * .55} ${s} ${s * .55} -${s} ${s * .55}z" fill="#fff"/><path d="M${x} ${y}v${s * 1.1}l${s} ${s * .55}v-${s * 1.1}z" fill="#E4EAEE"/><path d="M${x + s * 2} ${y}v${s * 1.1}l-${s} ${s * .55}v-${s * 1.1}z" fill="#C6D1D8"/><path d="M${x} ${y}l${s} -${s * .55} ${s} ${s * .55}v${s * 1.1}l-${s} ${s * .55} -${s} -${s * .55}z" fill="none" stroke="#6F8792" stroke-width="1.1" stroke-linejoin="round"/>`;
const icons = {
  cubes: `${cube(4, 22, 7)}${cube(18, 24, 7)}${cube(11, 12, 7)}<g fill="#fff" stroke="#9FB0BC" stroke-width=".8"><circle cx="34" cy="10" r="1.6"/><circle cx="30" cy="6" r="1.1"/></g>`,
  bubbles: `<g fill="#DDF1FA" stroke="#3E95BC" stroke-width="1.6"><circle cx="14" cy="25" r="9"/><circle cx="28" cy="13" r="6"/><circle cx="30" cy="30" r="4"/><circle cx="20" cy="6" r="2.6"/></g><g fill="#fff"><circle cx="11" cy="21.5" r="2.6"/><circle cx="26" cy="11" r="1.6"/></g>`,
  sleepy: `<circle cx="17" cy="23" r="13" fill="#F3D9C0" stroke="${O}" stroke-width="1.8"/><path d="M9 22q3.5 3 7 0M19 22q3.5 3 7 0" stroke="${O}" stroke-width="1.8" fill="none" stroke-linecap="round"/><ellipse cx="17.500" cy="30" rx="3" ry="2" fill="#7A3B1E"/><path d="M27 5h8l-8 8h8" stroke="#7C6BB0" stroke-width="2.4" fill="none" stroke-linejoin="round" stroke-linecap="round"/><path d="M31 15h4l-4 4h4" stroke="#7C6BB0" stroke-width="1.8" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`,
  salt: `<path d="M12 15h16l2 20a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3z" fill="#fff" stroke="${O}" stroke-width="1.8"/><path d="M13 8h14l1 7H12z" fill="#B9C6CC" stroke="${O}" stroke-width="1.8" stroke-linejoin="round"/><g fill="${O}"><circle cx="17" cy="11.500" r="1"/><circle cx="20" cy="11.500" r="1"/><circle cx="23" cy="11.500" r="1"/></g><path d="M13 22h14" stroke="#9FB0BC" stroke-width="1.4"/><g fill="#fff" stroke="#9FB0BC" stroke-width=".8"><rect x="31" y="4" width="3" height="3" rx=".6"/><rect x="34" y="11" width="2.6" height="2.6" rx=".6"/><rect x="5" y="4" width="2.6" height="2.6" rx=".6"/></g>`,
  drop: `<path d="M19 4c7 9 11 15 11 21a11 11 0 0 1-22 0c0-6 4-12 11-21z" fill="#F2B530" stroke="#9A6510" stroke-width="1.8"/><path d="M13 24a6 6 0 0 0 4 7" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".85"/><path d="M33 26c2 3 3 4.5 3 6a3 3 0 0 1-6 0c0-1.500 1-3 3-6z" fill="#F2B530" stroke="#9A6510" stroke-width="1.2"/>`,
  crackedHeart: `<path d="M20 35C8 27 4 20 4 14a8 8 0 0 1 16-2 8 8 0 0 1 16 2c0 6-4 13-16 21z" fill="#E36A6A" stroke="#8E2C2C" stroke-width="1.8" stroke-linejoin="round"/><path d="M20 12l-3 7 5 3-4 6 2 5" stroke="#fff" stroke-width="2" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`,
  flask: `<path d="M15 4h10M16 4v10L6 31a4 4 0 0 0 3.500 6h21A4 4 0 0 0 34 31L24 14V4" fill="#fff" stroke="${O}" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 24h20l4 7a4 4 0 0 1-3.500 6h-21A4 4 0 0 1 6 31z" fill="#D86BB0"/><circle cx="16" cy="29" r="2" fill="#F7C4E4"/><circle cx="23" cy="32" r="1.400" fill="#F7C4E4"/><circle cx="31" cy="9" r="2.2" fill="#7FCB6E"/><circle cx="35" cy="15" r="1.600" fill="#F2B530"/>`,
  batteryLow: `<rect x="4" y="12" width="28" height="16" rx="4" fill="#fff" stroke="${O}" stroke-width="1.8"/><rect x="32" y="16.500" width="4" height="7" rx="1.500" fill="${O}"/><rect x="7" y="15" width="6" height="10" rx="2" fill="#E36A6A"/><path d="M21 31l-3 5M27 31l1 5" stroke="#9FB0BC" stroke-width="1.6" stroke-linecap="round"/>`,
  muscle: `<path d="M7 33c-2-7 1-12 6-13l5-1c-2-4-2-8 0-11 2-3 6-3 8-1l2 4c1 3-1 5-3 6l-1 4c4-3 10-1 11 4 1 6-3 9-9 9H11c-2 0-3-.5-4-1z" fill="#F1C49B" stroke="${O}" stroke-width="1.8" stroke-linejoin="round"/><path d="M20 26q4-4 9-1" stroke="#C98F6A" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M33 4l1.200 2.800L37 8l-2.800 1.200L33 12l-1.200-2.800L29 8l2.800-1.200z" fill="#F2C14E"/>`,
  sparkle: `<path d="M18 4l3 10 10 3-10 3-3 10-3-10-10-3 10-3z" fill="#F2C14E" stroke="#9A6510" stroke-width="1.4" stroke-linejoin="round"/><path d="M32 24l1.500 4 4 1.500-4 1.500-1.500 4-1.500-4-4-1.500 4-1.500z" fill="#FFE29A"/><circle cx="31" cy="8" r="2" fill="#FFE29A"/>`,
  heart: `<path d="M20 35C8 27 4 20 4 14a8 8 0 0 1 16-2 8 8 0 0 1 16 2c0 6-4 13-16 21z" fill="#F07A8E" stroke="#A33A4E" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 13a4 4 0 0 1 5-3" stroke="#fff" stroke-width="2.400" fill="none" stroke-linecap="round" opacity=".9"/>`,
  leaf: `<path d="M33 5C16 5 6 13 6 25c0 3 1 6 2 8 5-12 12-17 18-19-6 4-11 10-14 21 3 1 5 1 7 1 12 0 15-13 14-31z" fill="#5BB06B" stroke="#22663A" stroke-width="1.6" stroke-linejoin="round"/>`,
  battery: `<rect x="4" y="12" width="28" height="16" rx="4" fill="#fff" stroke="${O}" stroke-width="1.8"/><rect x="32" y="16.500" width="4" height="7" rx="1.500" fill="${O}"/><rect x="7" y="15" width="22" height="10" rx="2" fill="#7FCB6E"/><path d="M19 14l-5 7h5l-2 6 6-8h-5l2-5z" fill="#F2C14E" stroke="#9A6510" stroke-width="1" stroke-linejoin="round"/>`,
  glow: `<circle cx="18" cy="22" r="12" fill="#F1C49B" stroke="${O}" stroke-width="1.8"/><path d="M12 21q2-2 4 0M20 21q2-2 4 0" stroke="${O}" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M14 26q4 4 8 0" stroke="${O}" stroke-width="1.6" fill="none" stroke-linecap="round"/><g fill="#F29C8F" opacity=".8"><ellipse cx="11" cy="25" rx="2.400" ry="1.500"/><ellipse cx="25" cy="25" rx="2.400" ry="1.500"/></g><path d="M33 3l1.300 3.200L37.500 7.500l-3.200 1.300L33 12l-1.300-3.200L28.500 7.500l3.200-1.300z" fill="#F2C14E"/><circle cx="35" cy="16" r="1.500" fill="#F2C14E"/>`,
  calm: `<path d="M7 19h22v6a9 9 0 0 1-9 9h-4a9 9 0 0 1-9-9z" fill="#fff" stroke="${O}" stroke-width="1.8"/><path d="M29 21h2a4 4 0 0 1 0 8h-3" stroke="${O}" stroke-width="1.8" fill="none"/><path d="M9 21h18v3a8 8 0 0 1-1 3H10a8 8 0 0 1-1-3z" fill="#C9822F" opacity=".75"/><path d="M14 15c-2-3 2-4 0-8M21 15c-2-3 2-4 0-8" stroke="#9FB0BC" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M33 6c1.500-1.500 4 0 2.500 2L33 10.500 30.500 8C29 6 31.500 4.500 33 6z" fill="#F07A8E"/>`,
  honey: `<path d="M10 4h20l-2 6H12z" fill="#C9822F" stroke="#7A4A10" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 10h16l3 8v12a5 5 0 0 1-5 5H14a5 5 0 0 1-5-5V18z" fill="#F2B530" stroke="#7A4A10" stroke-width="1.6" stroke-linejoin="round"/><path d="M16 18l4-2.300 4 2.300v4.600l-4 2.300-4-2.300z" fill="#FFE29A" stroke="#9A6510" stroke-width="1"/><path d="M13 21v6" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".7"/>`,
  grain: `<path d="M20 37V12" stroke="#8A5A1E" stroke-width="2" stroke-linecap="round"/><g fill="#E8C06A" stroke="#8A5A1E" stroke-width="1.300"><ellipse cx="20" cy="7" rx="3" ry="5"/><ellipse cx="14" cy="15" rx="3" ry="5" transform="rotate(-35 14 15)"/><ellipse cx="26" cy="15" rx="3" ry="5" transform="rotate(35 26 15)"/><ellipse cx="14" cy="24" rx="3" ry="5" transform="rotate(-35 14 24)"/><ellipse cx="26" cy="24" rx="3" ry="5" transform="rotate(35 26 24)"/></g>`,
  nut: `<path d="M20 4c8 3 12 12 10 21-2 8-8 12-10 12s-8-4-10-12C8 16 12 7 20 4z" fill="#D9A066" stroke="#7A4A20" stroke-width="1.700"/><path d="M20 8c-1 8-1 18 0 26M15 14q-2 8 0 16M25 14q2 8 0 16" stroke="#A86F3A" stroke-width="1.200" fill="none"/>`,
  olive: `<path d="M5 34C14 26 24 18 36 6" stroke="#5C4326" stroke-width="2" stroke-linecap="round"/><path d="M15 26c-6 0-10-3-11-7 5-1 9 1 11 7zM26 16c0-6 2-10 6-12 1 5-1 10-6 12z" fill="#6FA35A" stroke="#33602A" stroke-width="1.200"/><ellipse cx="22" cy="27" rx="5" ry="6.500" transform="rotate(-30 22 27)" fill="#4F6B2A" stroke="#2C3E14" stroke-width="1.300"/><ellipse cx="31" cy="19" rx="4" ry="5.500" transform="rotate(-30 31 19)" fill="#7D9A3A" stroke="#3D5016" stroke-width="1.300"/><circle cx="20.500" cy="25" r="1.400" fill="#fff" opacity=".6"/>`
};
const icon = k => `<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false">${icons[k] ?? icons.sparkle}</svg>`;

/* ===== الولد: نفس الكاركتر، مرة تعبان ومرة نشيط ===== */
const SK = "#F1C49B", HAIR = "#4A2C1A";
const head = mood => `<g class="kid-head"${mood === "tired" ? ' transform="rotate(-7 50 40)"' : ""}>
  <circle cx="28" cy="42" r="5" fill="${SK}" stroke="${O}" stroke-width="2.200"/><circle cx="72" cy="42" r="5" fill="${SK}" stroke="${O}" stroke-width="2.200"/>
  <circle cx="50" cy="40" r="22" fill="${SK}" stroke="${O}" stroke-width="2.500"/>
  <path d="M28 37c0-14 11-21 23-21 11 0 21 7 21 19-5-5-12-6-17-3-4-5-12-5-16 0-4 0-8 2-11 5z" fill="${HAIR}" stroke="${O}" stroke-width="2" stroke-linejoin="round"/>
  ${mood === "tired"
    ? `<path d="M37 43q5 3.500 10 0M53 43q5 3.500 10 0" stroke="${O}" stroke-width="2.400" fill="none" stroke-linecap="round"/><path d="M38 47.500q4 2 8 0M54 47.500q4 2 8 0" stroke="#C98F6A" stroke-width="1.500" fill="none" stroke-linecap="round"/>
       <path d="M44 54q3-2.500 6 0t6 0" stroke="${O}" stroke-width="2.200" fill="none" stroke-linecap="round"/>
       <path class="kid-sweat" d="M74 22c3 4 4.500 6 4.500 8a4.500 4.500 0 0 1-9 0c0-2 1.500-4 4.500-8z" fill="#9AD6F0" stroke="#2C7DA0" stroke-width="1.500"/>`
    : `<path d="M37 44q5-6 10 0M53 44q5-6 10 0" stroke="${O}" stroke-width="2.600" fill="none" stroke-linecap="round"/>
       <g fill="#F29C8F" opacity=".85"><ellipse cx="36" cy="50" rx="4" ry="2.400"/><ellipse cx="64" cy="50" rx="4" ry="2.400"/></g>
       <path d="M41 51q9 11 18 0z" fill="#7A3B1E" stroke="${O}" stroke-width="2.200" stroke-linejoin="round"/><path d="M45 55q5 3 10 0" stroke="#E57B66" stroke-width="2.200" fill="none" stroke-linecap="round"/>`}
</g>`;
const kids = {
  tired: `<svg class="kid kid-tired" viewBox="0 0 100 130" aria-hidden="true" focusable="false">
    <ellipse cx="50" cy="126" rx="30" ry="3.500" fill="#07292A" opacity=".14"/>
    <g fill="#3E6E6C" stroke="${O}" stroke-width="2.200"><rect x="35" y="102" width="13" height="18" rx="5"/><rect x="52" y="102" width="13" height="18" rx="5"/></g>
    <g fill="#C9822F" stroke="${O}" stroke-width="2"><ellipse cx="40" cy="121" rx="9" ry="4.500"/><ellipse cx="60" cy="121" rx="9" ry="4.500"/></g>
    <ellipse cx="50" cy="88" rx="29" ry="24" fill="#A9C3C1" stroke="${O}" stroke-width="2.500"/>
    <path d="M36 80q14 6 28 0" stroke="#fff" stroke-width="2" fill="none" opacity=".5" stroke-linecap="round"/>
    <path d="M24 78q-7 12-3 24" stroke="${O}" stroke-width="10" fill="none" stroke-linecap="round"/><path d="M24 78q-7 12-3 24" stroke="#A9C3C1" stroke-width="6" fill="none" stroke-linecap="round"/>
    <path d="M76 78q7 12 3 24" stroke="${O}" stroke-width="10" fill="none" stroke-linecap="round"/><path d="M76 78q7 12 3 24" stroke="#A9C3C1" stroke-width="6" fill="none" stroke-linecap="round"/>
    <circle cx="21" cy="105" r="5" fill="${SK}" stroke="${O}" stroke-width="2"/><circle cx="79" cy="105" r="5" fill="${SK}" stroke="${O}" stroke-width="2"/>
    ${head("tired")}
  </svg>`,
  fit: `<svg class="kid kid-fit" viewBox="0 0 100 130" aria-hidden="true" focusable="false">
    <ellipse cx="50" cy="126" rx="24" ry="3.500" fill="#07292A" opacity=".14"/>
    <path d="M42 108l-4 12M58 108l5 12" stroke="${O}" stroke-width="9" stroke-linecap="round"/><path d="M42 108l-4 12M58 108l5 12" stroke="${SK}" stroke-width="5" stroke-linecap="round"/>
    <g fill="#C9822F" stroke="${O}" stroke-width="2"><ellipse cx="36" cy="122" rx="8.500" ry="4.200"/><ellipse cx="65" cy="122" rx="8.500" ry="4.200"/></g>
    <path d="M35 98h30l2 12H54l-4-5-4 5H33z" fill="${O}" stroke="${O}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M37 64h26q5 0 6 5l3 27q0 4-4 4H32q-4 0-4-4l3-27q1-5 6-5z" fill="#C9822F" stroke="${O}" stroke-width="2.500" stroke-linejoin="round"/>
    <path d="M50 74c4 0 6 3 5 7-4 0-6-3-5-7zM50 74c-4 1-5 4-4 7 3 0 5-3 4-7z" fill="#2F7D45"/>
    <path d="M33 70q-12 8-5 20" stroke="${O}" stroke-width="10" fill="none" stroke-linecap="round"/><path d="M33 70q-12 8-5 20" stroke="${SK}" stroke-width="6" fill="none" stroke-linecap="round"/>
    <g class="kid-flex"><path d="M66 70h15l3-16" stroke="${O}" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M66 70h15l3-16" stroke="${SK}" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M70 66q5-7 11-2" stroke="${O}" stroke-width="2.200" fill="${SK}" stroke-linecap="round"/>
      <circle cx="84.500" cy="51" r="6" fill="${SK}" stroke="${O}" stroke-width="2.200"/></g>
    ${head("fit")}
    <g class="kid-spark" fill="#F2C14E" stroke="#9A6510" stroke-width=".8"><path d="M92 34l1.500 3.500 3.500 1.500-3.500 1.500L92 44l-1.500-3.500L87 39l3.500-1.500z"/><path d="M14 20l1.200 2.800 2.800 1.200-2.800 1.200L14 28l-1.200-2.800L10 24l2.800-1.200z"/></g>
  </svg>`
};

/* صور الولد الجديدة (زعلان قبل / مبسوط بعد) بدل الرسمة */
const kidImg = {
  sad: `<img class="kid kid-photo kid-tired" data-src="assets/hero/boy-sad.webp" alt="" width="89" height="296">`,
  happy: `<img class="kid kid-photo kid-fit" data-later="assets/hero/boy-happy.webp" alt="" width="91" height="296">`
};
/* ===== البدايل والكلام: قصير ودافي، من غير أرقام ومن غير تخويف ===== */
const items = [
  {name: "الشيبسي", glyph: "bag", sku: "sku-48", img: "assets/hero/crisps.webp", back: "assets/hero/bh-nuts-mix.webp",
    before: [["salt", "ملح كثير"], ["drop", "زيت مقلي"], ["batteryLow", "شبع لا يدوم"]],
    after: [["nut", "قرمشة طبيعية"], ["muscle", "طاقة تدوم"], ["leaf", "دون إضافات"]],
    line: "قرمشة حقيقية تشبعك حتى الغداء."},
  {name: "سبريد الشوكولاتة", glyph: "jar", sku: "sku-20", img: "assets/hero/cocoa-spread.webp", back: "assets/hero/gp-hazelnut-spread.webp",
    before: [["cubes", "سكر زائد"], ["drop", "زيوت ثقيلة"], ["sleepy", "إفطار ثقيل"]],
    after: [["heart", "المتعة نفسها"], ["leaf", "مكونات بسيطة"], ["battery", "صباح نشيط"]],
    line: "طعم الشوكولاتة الذي تحبه، بمكونات تعرفها."},
  {name: "زيت الطبخ المكرر", glyph: "oil", sku: "sku-4", img: "assets/hero/cooking-oil.webp", back: "assets/hero/bh-olive-oil.webp",
    before: [["drop", "زيت مكرر"], ["flask", "تكرير زائد"], ["sleepy", "طعم ثقيل"]],
    after: [["olive", "زيت زيتون"], ["heart", "قلب مطمئن"], ["sparkle", "طبخة أهنأ"]],
    line: "طبختك المفضلة نفسها، بزيت تثق به."},
  {name: "المربى", glyph: "jar", sku: "sku-31", img: "assets/hero/jam.webp", back: "assets/hero/bh-clover-honey.webp",
    before: [["cubes", "سكر كثير"], ["flask", "ألوان صناعية"], ["batteryLow", "طاقة تهبط"]],
    after: [["honey", "من خلية النحل"], ["sparkle", "حلاوة طبيعية"], ["battery", "طاقة هادئة"]],
    line: "ملعقة عسل تحلّي الإفطار والزبادي."},
  {name: "الشوكولاتة والبارات", glyph: "bar", sku: "sku-39", img: "assets/hero/chocolate-bar.webp", back: "assets/hero/bh-sukkari-dates.webp",
    before: [["cubes", "سكر زائد"], ["batteryLow", "طاقة تهبط"], ["sleepy", "خمول بعدها"]],
    after: [["leaf", "من النخلة"], ["muscle", "طاقة ثابتة"], ["heart", "وجبة تشبع"]],
    line: "وجبة خفيفة حلوة في حقيبتك، تشبع وتُسعد."},
  {name: "الكورن فليكس", glyph: "box", sku: "sku-65", img: "assets/hero/cornflakes.webp",
    before: [["cubes", "سكر مضاف"], ["flask", "نكهات مضافة"], ["batteryLow", "جوع بسرعة"]],
    after: [["grain", "حبة كاملة"], ["battery", "شبع أطول"], ["muscle", "صباح قوي"]],
    line: "طبق دافئ في دقائق يشبعك حتى الغداء."},
  {name: "الدقيق الأبيض", glyph: "box", sku: "sku-66", img: "assets/hero/flour-sack.webp", back: "assets/hero/bh-oat-flour.webp",
    before: [["flask", "دقيق مكرر"], ["batteryLow", "جوع بسرعة"], ["sleepy", "ثقيل على المعدة"]],
    after: [["grain", "حبة كاملة"], ["battery", "شبع أطول"], ["heart", "طعام منزلي"]],
    line: "عجين وفطائر وتغطية مقرمشة، من دقيق الشوفان."},
  {name: "المايونيز", glyph: "jar", sku: "sku-23", img: "assets/hero/mayonnaise.webp", back: "assets/hero/bh-tahini.webp",
    before: [["drop", "دهون كثيرة"], ["flask", "مواد حافظة"], ["sleepy", "ثقيل على المعدة"]],
    after: [["leaf", "سمسم خام"], ["muscle", "دسم مفيد"], ["sparkle", "صوص في دقيقة"]],
    line: "طحينة وليمون وماء: صوص جاهز في دقيقة."},
  {name: "الخل الأبيض", glyph: "bottle", sku: "sku-9", img: "assets/hero/white-vinegar.webp", back: "assets/hero/bh-apple-vinegar.webp",
    before: [["salt", "طعم حاد"], ["leaf", "دون فاكهة"], ["drop", "حموضة قوية"]],
    after: [["leaf", "من التفاح"], ["sparkle", "طعم ألطف"], ["heart", "سلطة أهنأ"]],
    line: "لمسة حامضة للسلطة والتتبيلة، من خل التفاح الطبيعي."},
  {name: "السكر الأبيض", glyph: "sugar", sku: "sku-76", img: "assets/hero/sugar-cubes.webp", back: "assets/hero/stevia.webp",
    before: [["cubes", "سكر أبيض"], ["batteryLow", "طاقة تهبط"], ["sleepy", "انتفاخ وخمول"]],
    after: [["leaf", "من ورقة نبات"], ["heart", "حلاوة خفيفة"], ["calm", "شاي أخف"]],
    line: "حلِّ الشاي والقهوة والحلوى دون سكر أبيض."}
].filter(item => variants.has(item.sku));
if (!items.length) return;

const state = {i: 0, flipped: false, paused: false, timer: 0, userPaused: false};
const ROT = [-5, 4, -3];
const sticker = ([k, t], n, offset) => `<li class="stk" style="--k:${n + offset};--r:${ROT[n % 3]}deg">${icon(k)}<span>${t}</span></li>`;
/* عمود: استيكرين. العمود التاني: استيكر + الولد */
const side = (list, cls, kid) => `<ul class="stk-col stk-a ${cls}">${list.slice(0, 2).map((s, n) => sticker(s, n, 0)).join("")}</ul>
  <div class="stk-col stk-b ${cls}">${list[2] ? `<ul>${sticker(list[2], 2, 0)}</ul>` : ""}<div class="kid-wrap">${kid}</div></div>`;

/* ضهر العملة (والولد المبسوط) مش باين أول ما الصفحة تفتح: بيتحمّل بعد الأساسيات وقبل أول لفّة */
const backImg = src => src.includes("/bh-")
  ? `<img class="hero-photo hero-cut" sizes="(min-width: 900px) 185px, 94px" data-later="${src}" data-srcset="${src.replace("hero/", "hero/s/")} 196w, ${src} 288w" alt="">`
  : `<img class="hero-photo hero-cut" data-later="${src}" alt="">`;
function slide(item, index) {
  const {product, option} = variants.get(item.sku);
  return `<div class="hero-slide" data-hero="${item.sku}" data-i="${index}" ${index ? "hidden" : ""}>
    <div class="stage">
      <div class="coin">
        <div class="coin-face coin-front">${art(item)}</div>
        <div class="coin-face coin-back">${item.back ? backImg(item.back) : photo(imageOf(item.sku), "hero-photo", "(min-width: 900px) 270px, 137px")}</div>
      </div>
      ${side(item.before, "bad", kidImg.sad)}
      ${side(item.after, "good", kidImg.happy)}
    </div>
    <div class="caption">
      <p class="cap-before"><small>بدل</small><b>${item.name}</b></p>
      <div class="cap-after"><small>بديل بيت الهنا</small><b>${product.name}</b><p>${item.line}</p>
        <a class="hero-link" data-product="${product.id}" href="#sku=${option[3] ?? ""}">عرض المنتج ←</a></div>
    </div>
  </div>`;
}

root.querySelector(".hero-stage-host").innerHTML = items.map(slide).join("");
const dots = root.querySelector(".hero-dots");
dots.innerHTML = items.map((item, i) => `<button type="button" aria-label="${item.name}" data-dot="${i}"></button>`).join("");
const slides = [...root.querySelectorAll(".hero-slide")];

let ready = false;
const wake = i => slides[i].querySelectorAll("img[data-later], img[data-src]").forEach(img => {
  if (img.dataset.later) img.dataset.src = img.dataset.later;
  window.bhLoadImg?.(img);
});
const afterLoad = () => setTimeout(() => { ready = true; wake(state.i); }, 300);
if (document.readyState === "complete") afterLoad(); else addEventListener("load", afterLoad, {once: true});

function paint() {
  if (ready || state.flipped) wake(state.i);
  /* وهي مقلوبة بنجهّز المنتج اللي بعده */
  if (state.flipped) wake((state.i + 1) % slides.length);
  slides.forEach((el, i) => {
    el.hidden = i !== state.i;
    el.classList.toggle("is-flipped", i === state.i && state.flipped);
  });
  [...dots.children].forEach((d, i) => d.setAttribute("aria-current", i === state.i ? "true" : "false"));
  root.setAttribute("data-flipped", state.flipped ? "true" : "false");
}

function step() {
  if (state.paused || state.userPaused) return;
  if (!state.flipped) state.flipped = true;
  else { state.flipped = false; state.i = (state.i + 1) % items.length; }
  paint();
}
function start() {
  stop();
  const wait = state.flipped ? FLIP_MS + BACK_MS : FRONT_MS;
  state.timer = setTimeout(() => { step(); start(); }, wait);
}
function stop() { clearTimeout(state.timer); }

dots.addEventListener("click", e => {
  const b = e.target.closest("[data-dot]");
  if (!b) return;
  state.i = Number(b.dataset.dot); state.flipped = false; paint(); if (motionOK) start();
});
/* دوسة على العملة تقلبها */
root.querySelector(".hero-stage-host").addEventListener("click", e => {
  if (!e.target.closest(".coin")) return;
  state.flipped = !state.flipped; paint(); if (motionOK) start();
});
/* سحب يمين/شمال: في العربي السحب لليسار يجيب اللي بعده، ولليمين يرجّع اللي قبله */
const host = root.querySelector(".hero-stage-host");
let sw = null, swiped = false;
const go = delta => {
  state.i = (state.i + delta + items.length) % items.length; state.flipped = false; paint();
  if (motionOK) start();
};
host.addEventListener("pointerdown", e => { if (e.button > 0) return; sw = {x: e.clientX, y: e.clientY}; swiped = false; });
host.addEventListener("pointermove", e => {
  if (!sw) return;
  const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
  if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) { swiped = true; sw = null; go(dx < 0 ? 1 : -1); }
});
const endSw = () => { sw = null; };
host.addEventListener("pointerup", endSw); host.addEventListener("pointercancel", endSw);
host.addEventListener("click", e => { if (swiped) { swiped = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
document.addEventListener("visibilitychange", () => document.hidden ? stop() : motionOK && start());

paint();
if (motionOK) start();
window.heroStep = step;

/* ===== منتجاتنا في الرئيسية: الأصناف بصورها، والدوسة تفتح المتجر على الصنف ===== */
const strip = document.getElementById("hp-scroll");
/* كل قسم: كولاج من ٣–٤ صور منتجات من نفس القسم، بنفس مقاس كروت الوصفات الكبيرة */
const countLabel = n => n === 1 ? "منتج واحد" : n === 2 ? "منتجان" : number.format(n) + (n <= 10 ? " منتجات" : " منتج");
const catImages = (id, fallback) => {
  const list = products.filter(p => p.category === id)
    .flatMap(p => [p.options.find(o => o[4])?.[4] ?? p.image]).filter(Boolean);
  return [...new Set([...list, fallback].filter(Boolean))].slice(0, 4);
};
const card = ([id, label, image], index, clone) => {
  const pics = catImages(id, image);
  const count = products.filter(p => p.category === id).length;
  return `<a class="cat-card" href="#shop" data-home-cat="${id}" style="--tone:${index % 3}"${clone ? ' data-clone aria-hidden="true" tabindex="-1"' : ""}>
    <span class="cc-collage" data-n="${pics.length}">${pics.map((pic, i) => `<span class="cc-pic" style="--k:${i}">${photo(pic, "cc-img", "(min-width: 900px) 155px, 111px")}</span>`).join("")}</span>
    <span class="cc-txt"><b>${label}</b><small>${countLabel(count)}</small></span>
  </a>`;
};
/* شريط لا نهائي: ٣ نسخ من الأقسام (النسخة اللي في النص هي الأصلية)، بنبدأ من النص
   فيبقى فيه أقسام يمين وشمال، ولما يقرب من الطرف بنرجّعه نسخة كاملة من غير ما يبان. */
if (strip && typeof categories !== "undefined") {
  const n = categories.length;
  const loop = n > 1;
  const markup = () => loop
    ? [0, 1, 2].map(set => categories.map((c, i) => card(c, i, set !== 1)).join("")).join("")
    : categories.map((c, i) => card(c, i, false)).join("");
  strip.innerHTML = markup();
  window.bhHomeCats = () => { const at = strip.scrollLeft; strip.innerHTML = markup(); strip.scrollLeft = at; };
  const cards = () => strip.querySelectorAll(".cat-card");
  const sign = () => getComputedStyle(strip).direction === "rtl" ? -1 : 1;
  const setWidth = () => { const list = cards(); return loop ? Math.abs(list[n].offsetLeft - list[0].offsetLeft) : 0; };
  const step = () => { const list = cards(); return list.length > 1 ? Math.abs(list[1].offsetLeft - list[0].offsetLeft) : strip.clientWidth; };
  /* يحط الكارت رقم i في نص الشريط */
  const centerOn = i => {
    const el = cards()[i]; if (!el) return;
    strip.scrollLeft += (el.offsetLeft + el.offsetWidth / 2) - (strip.scrollLeft + strip.clientWidth / 2) + 0;
  };
  const jump = delta => {
    strip.style.scrollSnapType = "none";
    strip.scrollLeft += delta;
    requestAnimationFrame(() => { strip.style.scrollSnapType = ""; });
  };
  const wrap = () => {
    if (!loop) return;
    const W = setWidth(); if (!W) return;
    const pos = Math.abs(strip.scrollLeft);
    if (pos < W * .5) jump(sign() * W);
    else if (pos > W * 1.5) jump(-sign() * W);
  };
  const start = () => { if (loop) { strip.style.scrollBehavior = "auto"; centerOn(n); strip.style.scrollBehavior = ""; } };
  requestAnimationFrame(start);
  addEventListener("load", start, {once: true});
  let resizeT; addEventListener("resize", () => { clearTimeout(resizeT); resizeT = setTimeout(start, 150); });
  let endT;
  const settle = () => { clearTimeout(endT); endT = setTimeout(wrap, 140); };
  if ("onscrollend" in window) strip.addEventListener("scrollend", wrap); else strip.addEventListener("scroll", settle, {passive: true});
  /* أسهم يمين وشمال: "التالي" في اتجاه القراءة (شمال في العربي) */
  document.querySelectorAll("[data-hpc]").forEach(btn => btn.addEventListener("click", () => {
    wrap();
    strip.scrollBy({left: Number(btn.dataset.hpc) * sign() * step(), behavior: motionOK ? "smooth" : "auto"});
  }));
  strip.addEventListener("keydown", e => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const forward = (e.key === "ArrowLeft") === (sign() === -1);
    document.querySelector(`[data-hpc="${forward ? 1 : -1}"]`)?.click();
  });
}
document.addEventListener("click", e => {
  const a = e.target.closest("[data-home-cat]");
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  const id = a.dataset.homeCat;
  if (location.hash !== "#shop") location.hash = "#shop";
  setTimeout(() => selectCategory(id, true, true), 60);
});
})();
