/* ---------- staff names (manager) ---------- */
async function refreshStaff(){S.staff=await fetchAll(()=>sb.from("staff").select("*").order("name"))}
function vStaff(){
  if(S.me.role!=="manager"){S.view="sell";render();return}
  S.staffLoc=S.staffLoc||"main";
  const draw=()=>{
    const list=S.staff.filter(s=>s.location_id===S.staffLoc);
    $("#sls").innerHTML=list.map(s=>`<div class="line"><div class="nm"><input type="text" value="${esc(s.name)}" data-n="${s.id}" ${s.active?"":"disabled"} style="width:100%">${s.active?"":`<div class="muted">موقوف</div>`}</div><button class="chip" data-t="${s.id}">${s.active?"إيقاف":"تشغيل"}</button></div>`).join("")||`<div class="muted" style="padding:10px 0">لسه مفيش أسماء في المكان ده. اكتب أول اسم تحت.</div>`;
    document.querySelectorAll("[data-n]").forEach(i=>i.onchange=async()=>{const v=i.value.trim();if(!v)return;const {error}=await sb.rpc("app_update_staff",{p_id:i.dataset.n,p_name:v,p_active:null});if(error){toast(error.message,true);return}await refreshStaff();draw();toast("اتحفظ")});
    document.querySelectorAll("[data-t]").forEach(b=>b.onclick=async()=>{const s=S.staff.find(x=>x.id===b.dataset.t);if(!s)return;const {error}=await sb.rpc("app_update_staff",{p_id:b.dataset.t,p_name:null,p_active:!s.active});if(error){toast(error.message,true);return}await refreshStaff();draw()});
  };
  $("#main").innerHTML=`<h2>الموظفون</h2><div class="muted" style="margin-bottom:8px">الأسماء بتظهر في شاشة البيع عند كل فرع، وكل عملية بيع بتتسجل باسم الموظف اللي باع.</div><div class="card"><label>المكان<select id="sl">${S.locs.map(l=>`<option value="${l.id}" ${l.id===S.staffLoc?"selected":""}>${esc(l.name)}</option>`).join("")}</select></label><div id="sls" style="margin-top:10px"></div><div class="row" style="margin-top:10px"><input type="text" id="sn" class="sp" placeholder="اسم موظف جديد"><button class="btn" id="sa">إضافة</button></div></div>`;
  $("#sl").onchange=e=>{S.staffLoc=e.target.value;draw()};
  $("#sa").onclick=async e=>{const v=$("#sn").value.trim();if(!v){toast("اكتب الاسم",true);return}e.target.disabled=true;
    const {error}=await sb.rpc("app_add_staff",{p_location:S.staffLoc,p_name:v});
    if(error){toast(error.message,true);e.target.disabled=false;return}
    $("#sn").value="";await refreshStaff();draw();e.target.disabled=false;toast("اتضاف")};
  draw();
}
async function loadProfs(){const {data,error}=await sb.from("profiles").select("*").order("username");if(error)throw error;S.profs=data||[]}
const ROLE_T={manager:"منيجر",main:"مسؤول مخزن",branch:"فرع"};
const ROLE_PRESETS={
  "كاشير":{level:3,pages:["sell","stock"]},
  "محاسب":{level:3,pages:["exp","rep","log","all","cust"]},
  "تسويق":{level:2,pages:["prod","all","rep"]},
  "مدير":{level:4,pages:["sell","ord","all","stock","issue","recv","ret","review","sup","exp","prod","staff","cust","rep","log"]},
  "سوبر أدمن":{level:4,pages:["sell","ord","all","stock","issue","recv","ret","review","sup","exp","prod","staff","users","cust","set","rep","log"]}
};
const LEVEL_T={1:"عرض فقط",2:"عرض وقراءة",3:"عرض وتعديل",4:"عرض وتعديل وحذف"};
async function vUsers(){
  if(!can("users")&&S.me.role!=="manager"){toast("مش مسموح",true);return}
  $("#main").innerHTML=`<div class="row"><h2 class="sp">الحسابات والصلاحيات</h2><button class="btn" id="add">حساب جديد</button></div>
  <div class="muted" style="margin-bottom:8px">كل واحد بيدخل برقم تليفونه وكلمة السر بتاعته، وبيشوف الصفحات اللي انت مختارها له بس. كل واحد يقدر يغيّر كلمة السر بتاعته من «كلمة السر» في القائمة.</div>
  <div class="search"><input type="search" id="q" placeholder="اسم أو رقم" value="${esc(userState.q)}"></div><div id="uf"></div><div id="ub" class="muted">جاري التحميل...</div>`;
  $("#add").onclick=()=>userSheet(null);
  $("#q").oninput=e=>{userState.q=e.target.value;paintUsers()};
  fbar($("#uf"),userState,[{k:"role",opts:[["","كل الأدوار"],...Object.entries(ROLE_T)]},{k:"loc",opts:locOpts()},{k:"st",opts:[["","شغال وموقوف"],["on","شغال"],["off","موقوف"]]}],()=>{if(S.profs)paintUsers()});
  try{await loadProfs()}catch(e){$("#ub").textContent=e.message;return}
  paintUsers();
}
function paintUsers(){
  const q=norm(userState.q||"");
  const list=(S.profs||[]).filter(p=>!q||norm((p.full_name||"")+" "+(p.phone||"")+" "+p.username).includes(q)).filter(p=>(!userState.role||p.role===userState.role)&&(!userState.loc||p.location_id===userState.loc)&&(!userState.st||(p.active===false)===(userState.st==="off")));
  $("#ub").outerHTML=`<div class="table-wrap" id="ub" style="max-height:70vh"><table><thead><tr><th class="l">الاسم</th><th>التليفون</th><th>الدور</th><th>الصلاحية</th><th>الصفحات</th><th></th></tr></thead><tbody>${list.map(p=>`<tr><td class="l">${esc(p.full_name||p.username)}${p.active===false?" <span class=\"tag\">موقوف</span>":""}<div class="muted">${esc(p.username)}</div></td><td dir="ltr">${esc(p.phone||"—")}</td><td>${esc(ROLE_T[p.role]||p.role||"")}${p.location_id?"<div class=\"muted\">"+esc(locShort(p.location_id))+"</div>":""}</td><td>${esc(LEVEL_T[p.level||3])}</td><td>${Array.isArray(p.pages)&&p.pages.length?num(p.pages.length):"حسب الدور"}</td><td><button class="chip" data-u="${p.user_id}">تعديل</button></td></tr>`).join("")||`<tr><td colspan="6" class="muted">مفيش حسابات</td></tr>`}</tbody></table></div>`;
  $("#ub").querySelectorAll("[data-u]").forEach(b=>b.onclick=()=>userSheet(b.dataset.u));
}
function userSheet(uid){
  const p=uid?(S.profs||[]).find(x=>x.user_id===uid):null;
  const pages=p&&Array.isArray(p.pages)&&p.pages.length?p.pages:(ROLE_PAGES[p?p.role:"branch"]||ROLE_PAGES.branch);
  const allPages=Object.keys(PAGE_T);
  document.body.insertAdjacentHTML("beforeend",`<div class="sheet" id="sh"><div class="box" style="max-height:88vh;overflow:auto">
  <h2>${p?"تعديل حساب":"حساب جديد"}</h2>
  <label>الاسم<input type="text" id="un" value="${esc(p?(p.full_name||p.username):"")}"></label>
  <label>رقم التليفون<input type="text" id="up" dir="ltr" inputmode="tel" value="${esc(p?(p.phone||p.username):"")}" ${p?"disabled":""}></label>
  ${p?"":`<label>كلمة السر<input type="password" id="upw" placeholder="٦ حروف على الأقل"></label>`}
  <label>المسمى الوظيفي (بيملا الصلاحية والصفحات لوحده)<select id="ups"><option value="">— اختار مسمى —</option>${Object.keys(ROLE_PRESETS).map(k=>`<option>${esc(k)}</option>`).join("")}</select></label>
  <div class="row" style="flex-wrap:wrap">
    <label class="sp">الدور<select id="ur">${Object.entries(ROLE_T).map(([k,t])=>`<option value="${k}" ${(p?p.role:"branch")===k?"selected":""}>${t}</option>`).join("")}</select></label>
    <label class="sp">المكان<select id="ul"><option value="">بدون</option>${S.locs.map(l=>`<option value="${l.id}" ${p&&p.location_id===l.id?"selected":""}>${esc(l.name)}</option>`).join("")}</select></label>
  </div>
  <label>الصلاحية<select id="uv">${Object.entries(LEVEL_T).map(([k,t])=>`<option value="${k}" ${(p?String(p.level||3):"3")===k?"selected":""}>${t}</option>`).join("")}</select></label>
  <div style="margin-top:10px"><b>الصفحات المسموحة</b><div class="muted" style="margin-bottom:6px">اختار اللي يشوفه. لو مفيش اختيار، بيمشي على صلاحية الدور.</div>
  <div class="chips" style="flex-wrap:wrap;overflow:visible">${allPages.map(k=>`<label class="chip" style="display:inline-flex;align-items:center;gap:6px"><input type="checkbox" value="${k}" ${pages.includes(k)?"checked":""}>${esc(PAGE_T[k])}</label>`).join("")}</div></div>
  ${p?`<div class="row" style="margin-top:12px;flex-wrap:wrap"><input type="password" id="rpw" class="sp" placeholder="كلمة سر جديدة (اختياري)"><button class="chip" id="setpw">تغيير</button><button class="chip" id="tgl">${p.active===false?"تشغيل الحساب":"إيقاف الحساب"}</button></div>`:""}
  <div class="row" style="margin-top:14px"><button class="btn ghost" id="cc">إلغاء</button><button class="btn" id="ok">حفظ</button></div></div></div>`);
  $("#cc").onclick=closeSheet;
  if($("#ups"))$("#ups").onchange=e=>{const pr=ROLE_PRESETS[e.target.value];if(!pr)return;
    $("#uv").value=String(pr.level);
    document.querySelectorAll("#sh input[type=checkbox]").forEach(i=>{i.checked=pr.pages.includes(i.value)})};
  const chosen=()=>[...document.querySelectorAll("#sh input[type=checkbox]")].filter(i=>i.checked).map(i=>i.value);
  $("#ok").onclick=async e=>{
    const nm=$("#un").value.trim(),ph=$("#up").value.trim(),role=$("#ur").value,loc=$("#ul").value||null,lv=Number($("#uv").value),pgs=chosen();
    if(!nm){toast("اكتب الاسم",true);return}
    e.target.disabled=true;
    let res;
    if(p){res=await sb.rpc("app_admin_update_user",{p_user:p.user_id,p_name:nm,p_role:role,p_location:loc,p_level:lv,p_pages:pgs.length?pgs:null,p_active:p.active!==false})}
    else{const pw=$("#upw").value;res=await sb.rpc("app_admin_create_user",{p_phone:ph,p_password:pw,p_name:nm,p_role:role,p_location:loc,p_level:lv,p_pages:pgs.length?pgs:null})}
    e.target.disabled=false;
    if(res.error){toast(res.error.message,true);return}
    await loadProfs();closeSheet();toast("اتحفظ");paintUsers();
  };
  if(p){
    $("#setpw").onclick=async()=>{const v=$("#rpw").value;if(v.length<6){toast("٦ حروف على الأقل",true);return}
      const {error}=await sb.rpc("app_admin_set_password",{p_user:p.user_id,p_password:v});
      if(error){toast(error.message,true);return}toast("كلمة السر اتغيرت")};
    $("#tgl").onclick=async()=>{const {error}=await sb.rpc("app_admin_update_user",{p_user:p.user_id,p_name:p.full_name||p.username,p_role:p.role,p_location:p.location_id,p_level:p.level||3,p_pages:(Array.isArray(p.pages)&&p.pages.length)?p.pages:null,p_active:p.active===false});
      if(error){toast(error.message,true);return}await loadProfs();closeSheet();paintUsers();toast("اتحدث")};
  }
}
