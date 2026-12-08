/* "هنّو": رسمة الكاركتر (بيت بإيدين ورجلين وسعفة نخلة). بتستخدم في المساعد العايم وفي تحدي "بدّل واكسب". */
let hannoCount = 0;
window.hannoSVG = (extra = "") => {
  const n = ++hannoCount, hb = "hb" + n, hr = "hr" + n;
  return `<svg class="hanno ${extra}" viewBox="0 0 140 170" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="${hb}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFDF6"/><stop offset="1" stop-color="#F3E3C4"/></linearGradient>
    <linearGradient id="${hr}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1B5A5B"/><stop offset="1" stop-color="#07292A"/></linearGradient>
  </defs>
  <ellipse class="h-shadow" cx="70" cy="164" rx="34" ry="5" fill="#07292A" opacity=".16"/>
  <g class="h-legs">
    <g class="h-leg h-leg-l"><path d="M54 138 v16" stroke="#0F3D3E" stroke-width="8" stroke-linecap="round"/><ellipse cx="50" cy="157" rx="11" ry="6" fill="#C9822F" stroke="#07292A" stroke-width="2.5"/></g>
    <g class="h-leg h-leg-r"><path d="M86 138 v16" stroke="#0F3D3E" stroke-width="8" stroke-linecap="round"/><ellipse cx="90" cy="157" rx="11" ry="6" fill="#C9822F" stroke="#07292A" stroke-width="2.5"/></g>
  </g>
  <g class="h-body">
    <g class="h-arm h-arm-l"><path d="M34 96 q-16 -2 -20 -20" stroke="#0F3D3E" stroke-width="8" stroke-linecap="round" fill="none"/><circle cx="13" cy="74" r="7.5" fill="#F3E3C4" stroke="#0F3D3E" stroke-width="3"/></g>
    <g class="h-arm h-arm-r"><path d="M106 96 q16 -2 20 -20" stroke="#0F3D3E" stroke-width="8" stroke-linecap="round" fill="none"/><circle cx="127" cy="74" r="7.5" fill="#F3E3C4" stroke="#0F3D3E" stroke-width="3"/></g>
    <g transform="translate(70 26)"><g class="h-frond">
      <path d="M0 6 C-6 -6 -18 -10 -26 -6 C-16 -4 -9 0 0 6Z" fill="#2F7D45"/>
      <path d="M0 6 C6 -6 18 -10 26 -6 C16 -4 9 0 0 6Z" fill="#2F7D45"/>
      <path d="M0 6 C-2 -8 -6 -16 -12 -20 C-4 -12 -2 -4 0 6Z" fill="#3E9A57"/>
      <path d="M0 6 C2 -8 6 -16 12 -20 C4 -12 2 -4 0 6Z" fill="#3E9A57"/>
      <circle cx="-4" cy="8" r="3.6" fill="#7A3B1E"/><circle cx="3" cy="9" r="3.6" fill="#8E4A26"/>
    </g></g>
    <path d="M70 28 L116 66 V128 Q116 140 104 140 H36 Q24 140 24 128 V66Z" fill="url(#${hb})" stroke="url(#${hr})" stroke-width="6" stroke-linejoin="round"/>
    <path d="M18 70 L70 26 L122 70" fill="none" stroke="url(#${hr})" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
    <g class="h-cheeks" fill="#E0A85C" opacity=".6"><ellipse cx="44" cy="102" rx="7.5" ry="4.5"/><ellipse cx="96" cy="102" rx="7.5" ry="4.5"/></g>
    <g class="h-eyes">
      <g class="h-eye"><ellipse cx="54" cy="86" rx="7.5" ry="9" fill="#07292A"/><circle cx="56.8" cy="82.2" r="2.8" fill="#fff"/></g>
      <g class="h-eye"><ellipse cx="86" cy="86" rx="7.5" ry="9" fill="#07292A"/><circle cx="88.8" cy="82.2" r="2.8" fill="#fff"/></g>
    </g>
    <g class="h-stars" fill="#E0A85C" stroke="#7E4A12" stroke-width="1"><path d="M54 76l2.8 5.8 6.4.9-4.6 4.5 1.1 6.4-5.7-3-5.7 3 1.1-6.4-4.6-4.5 6.4-.9z"/><path d="M86 76l2.8 5.8 6.4.9-4.6 4.5 1.1 6.4-5.7-3-5.7 3 1.1-6.4-4.6-4.5 6.4-.9z"/></g>
    <path class="h-mouth" d="M59 105 Q70 117 81 105 Z" fill="#7A3B1E" stroke="#07292A" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <path class="h-tongue" d="M65 110 Q70 114 75 110" stroke="#E57B66" stroke-width="3" fill="none" stroke-linecap="round"/>
    <rect x="61" y="120" width="18" height="20" rx="4" fill="#E0A85C" opacity=".4"/>
  </g>
</svg>`;
};
