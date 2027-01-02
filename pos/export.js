/* Client-side exports. Real OOXML workbooks; text stays text, never Excel formulas.
   PDF uses the browser print engine, which preserves Arabic shaping and page breaks. */
const EX_LABELS={id:"رقم السجل",created_at:"التاريخ",location_id:"الفرع",channel:"مصدر البيع",employee:"البائع",seller_code:"كود البائع",customer_id:"رقم العميل",subtotal:"قبل الخصم",discount_amount:"الخصم",total:"الإجمالي",pay_method:"الدفع",voided_at:"تاريخ الإلغاء",void_reason:"سبب الإلغاء",code:"الكود",name:"الاسم",size_label:"الحجم",category:"القسم",price:"السعر",active:"نشط",site_visible:"ظاهر بالمتجر",image:"رابط الصورة",description:"الوصف",phone:"التليفون",points_lifetime:"النقاط",cashback_balance:"الكاش باك",expense_date:"اليوم",kind:"النوع",amount:"المبلغ",details:"البيان",recorded_by:"المسؤول",sale_id:"الفاتورة",status:"الحالة",employee_name:"الموظف",qty:"الكمية",bills:"عدد الفواتير",gross:"الإجمالي قبل الخصم",discount:"الخصم",net:"الصافي",sold_qty:"المباع",balance:"الرصيد",day:"اليوم",product_id:"رقم المنتج"};
const exLabels=keys=>keys.map(k=>EX_LABELS[k]||k);
const EX_IC='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg>';
function exportMount(host,get){
  if(!host||!canAct("export_data"))return;let b=host.querySelector(':scope > [data-export]');
  if(!b){b=document.createElement('button');b.type='button';b.className='chip';b.dataset.export='1';b.innerHTML=EX_IC+' تصدير';host.append(b)}
  b.onclick=()=>exportDialog(get);
}
const exCell=v=>v==null?'':typeof v==='number'&&Number.isFinite(v)?v:typeof v==='object'?JSON.stringify(v):String(v);
const exXml=s=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const exCol=n=>{let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s};
function exZip(files){
  const enc=new TextEncoder(),blocks=[],central=[];let offset=0;
  const crc=bytes=>{let c=0xffffffff;for(const b of bytes){c^=b;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0)}return (c^0xffffffff)>>>0};
  const header=(size,fn)=>{const b=new Uint8Array(size);fn(new DataView(b.buffer));return b};
  for(const [name,content] of files){const n=enc.encode(name),b=typeof content==='string'?enc.encode(content):content,c=crc(b);
    const h=header(30,d=>{d.setUint32(0,0x04034b50,true);d.setUint16(4,20,true);d.setUint16(6,0x800,true);d.setUint32(14,c,true);d.setUint32(18,b.length,true);d.setUint32(22,b.length,true);d.setUint16(26,n.length,true)});
    blocks.push(h,n,b);
    const h2=header(46,d=>{d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);d.setUint16(6,20,true);d.setUint16(8,0x800,true);d.setUint32(16,c,true);d.setUint32(20,b.length,true);d.setUint32(24,b.length,true);d.setUint16(28,n.length,true);d.setUint32(42,offset,true)});
    central.push(h2,n);offset+=h.length+n.length+b.length;
  }
  const size=central.reduce((a,b)=>a+b.length,0),end=header(22,d=>{d.setUint32(0,0x06054b50,true);d.setUint16(8,files.length,true);d.setUint16(10,files.length,true);d.setUint32(12,size,true);d.setUint32(16,offset,true)});
  return new Blob([...blocks,...central,end],{type:'application/zip'});
}
function exWorkbook(sheets){
  const names=new Set();sheets=sheets.map((s,i)=>{let name=String(s.name||'تقرير').replace(/[\[\]:*?/\\]/g,' ').slice(0,27)||'تقرير';if(names.has(name))name+=' '+(i+1);names.add(name);return {...s,name}});
  const files=[['[Content_Types].xml',`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((s,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels','<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml',`<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s,i)=>`<sheet name="${exXml(s.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels',`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((s,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}</Relationships>`]];
  sheets.forEach((s,i)=>{
    if(s.rows.length>1048576)throw new Error('البيانات أكبر من حد Excel؛ اختار فترة أقصر.');
    files.push([`xl/worksheets/sheet${i+1}.xml`,`<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData>${s.rows.map((row,ri)=>`<row r="${ri+1}">${row.map((value,ci)=>{const v=exCell(value),ref=exCol(ci)+(ri+1);return typeof v==='number'?`<c r="${ref}"><v>${v}</v></c>`:`<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${exXml(v)}</t></is></c>`}).join('')}</row>`).join('')}</sheetData>${s.rows.length?`<autoFilter ref="A1:${exCol(s.rows.reduce((n,r)=>Math.max(n,r.length-1),0))}${s.rows.length}"/>`:''}</worksheet>`]);
  });
  return new Blob([exZip(files)],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
}
function exDownload(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),10000)}
function exPreview(sheets){return `<div class="ex-report">${sheets.map(s=>`<section><h2>بيت الهنا · ${esc(s.name)}</h2><div class="muted">تاريخ التصدير: ${esc(new Date().toLocaleString('ar-EG',{timeZone:'Africa/Cairo'}))}</div><table><thead><tr>${(s.rows[0]||[]).map(v=>`<th>${esc(exCell(v))}</th>`).join('')}</tr></thead><tbody>${s.rows.slice(1).map(r=>`<tr>${r.map(v=>`<td>${esc(exCell(v))}</td>`).join('')}</tr>`).join('')}</tbody></table></section>`).join('')}</div>`}
async function exImages(sheets){
  await document.fonts.ready;const files=[];
  for(const s of sheets){
    const columns=Math.max(1,s.rows[0]?.length||1),W=Math.max(1200,columns*165),cw=(W-60)/columns;
    const cv=document.createElement('canvas'),c=cv.getContext('2d');c.font='22px Cairo,Tahoma,Arial';
    const wrap=v=>{const lines=[];let line='';for(const char of String(exCell(v))){if(char==='\n'){lines.push(line);line='';continue}if(line&&c.measureText(line+char).width>cw-16){lines.push(line);line=''}line+=char}lines.push(line);return lines};
    const measured=s.rows.map((r,i)=>{const cells=r.map(wrap);return {cells,h:Math.max(60,Math.max(1,...cells.map(x=>x.length))*28+20),header:i===0}}),head=measured[0]||{cells:[],h:60};
    const pages=[];let page=[head],height=120+head.h;
    for(const row of measured.slice(1)){if(page.length>1&&(page.length>=31||height+row.h>11000)){pages.push(page);page=[head];height=120+head.h}page.push(row);height+=row.h}pages.push(page);
    for(let pn=0;pn<pages.length;pn++){
      const rows=pages[pn];cv.width=W;cv.height=120+rows.reduce((a,r)=>a+r.h,0);c.fillStyle='#fff';c.fillRect(0,0,cv.width,cv.height);c.fillStyle='#0f3d3e';c.fillRect(0,0,W,90);c.font='bold 28px Cairo,Tahoma,Arial';c.direction='rtl';c.textAlign='right';c.fillStyle='#fff';c.fillText('بيت الهنا · '+s.name+' · '+(pn+1)+' / '+pages.length,W-30,57,W-60);
      let y=108;for(const row of rows){row.cells.forEach((lines,ci)=>{const x=W-30-(ci+1)*cw;c.fillStyle=row.header?'#dceae9':'#fff';c.fillRect(x,y,cw,row.h);c.fillStyle='#07292a';c.font=(row.header?'bold ':'')+'22px Cairo,Tahoma,Arial';lines.forEach((line,k)=>c.fillText(line,x+cw-8,y+29+k*28,cw-16));c.strokeStyle='#cadbd7';c.strokeRect(x,y,cw,row.h)});y+=row.h}
      const blob=await new Promise(ok=>cv.toBlob(ok,'image/png'));if(!blob)throw new Error('تعذر إنشاء صورة التقرير');files.push([`report-${files.length+1}.png`,new Uint8Array(await blob.arrayBuffer())]);
    }
  }
  if(files.length===1)exDownload(new Blob([files[0][1]],{type:'image/png'}),'beit-elhana-report.png');else exDownload(exZip(files),'beit-elhana-report-images.zip');
}
async function exportDialog(get){
  if(!canAct('export_data'))return toast('غير مسموح بتصدير البيانات',true);
  try{const r=await sb.rpc('app_export_authorize');if(r.error||r.data!==true)throw r.error||new Error('غير مسموح بتصدير البيانات')}catch(e){return toast(e.message,true)}
  ppSheetOpen('تصدير البيانات','<h2>تصدير البيانات</h2><div id="exstate">جاري تجهيز كل الصفوف المطابقة للفلاتر...</div><button class="btn ghost" data-x>رجوع</button>');
  const host=$('#exstate');
  try{const sheets=await get();if(!host.isConnected)return;if(!sheets?.length)throw new Error('مفيش بيانات للتصدير');
    host.innerHTML=`<p>${sheets.map(s=>`${esc(s.name)}: ${num(Math.max(0,s.rows.length-1))} صف`).join('<br>')}</p><div class="ex-controls"><button class="btn" id="exxlsx">Excel .xlsx</button><button class="btn ghost" id="expdf">PDF / طباعة</button><button class="btn ghost" id="expng">صورة PNG</button></div><div class="muted">PDF يفتح معاينة الطباعة؛ اختار «حفظ كـ PDF». الصور الطويلة تُقسم صفحات داخل ملف ZIP.</div>`;
    $('#exxlsx').onclick=()=>exDownload(exWorkbook(sheets),'beit-elhana-'+cairoDay(0)+'.xlsx');
    $('#expdf').onclick=()=>{ppSheetOpen('معاينة PDF',`<div class="ex-controls noprint"><button class="btn" id="exprint">طباعة / حفظ PDF</button><button class="btn ghost" data-x>رجوع</button></div>${exPreview(sheets)}`);$('#sh').classList.add('ex-sheet');$('#exprint').onclick=()=>window.print()};
    $('#expng').onclick=async e=>{e.target.disabled=true;try{await exImages(sheets)}catch(err){toast(err.message,true)}finally{e.target.disabled=false}};
  }catch(e){if(host.isConnected)host.textContent='تعذر التصدير: '+e.message}
}
function stockExport(prods,locs){
  const suppliers=id=>(S.inventorySups?.items||[]).filter(i=>i.product_id===id).map(i=>S.inventorySups.suppliers.find(s=>s.id===i.supplier_id)?.name||'').filter(Boolean).join('، ');
  return [{name:'أرصدة المخزون',rows:[['الكود','المنتج','الحجم','القسم','المورد','سعر البيع',...locs.map(l=>l.name),'الإجمالي'],...prods.map(p=>[p.code,p.name,p.size_label,p.category,suppliers(p.id),Number(p.price||0),...locs.map(l=>hasRow(l.id,p.id)?getQty(l.id,p.id):''),locs.reduce((n,l)=>n+getQty(l.id,p.id),0)])]}];
}
async function salesExport(all=false){
  const day=rp.mode==='day',from=day?dayState.d:payYm(repState.y,repState.m),to=day?from:new Date(Date.UTC(repState.y,repState.m,0)).toISOString().slice(0,10);
  const next=new Date(to+'T12:00:00Z');next.setUTCDate(next.getUTCDate()+1);const end=next.toISOString().slice(0,10);
  let q=sb.from('sales').select('*').is('voided_at',null).gte('created_at',ppInstant(from,'00:00')).lt('created_at',ppInstant(end,'00:00')).order('created_at').order('id');
  if(repState.loc)q=q.eq('location_id',repState.loc);if(day&&dayState.emp)q=q.eq('employee',dayState.emp);if(day&&dayState.pay&&dayState.pay!=='none')q=q.eq('pay_method',dayState.pay);if(day&&dayState.pay==='none')q=q.is('pay_method',null);
  const sales=await fetchAll(()=>q);
  const allReturns=await fetchAll(()=>sb.from('returns').select('*').eq('status','posted').gte('created_at',ppInstant(from,'00:00')).lt('created_at',ppInstant(end,'00:00')).order('created_at').order('id'));
  const originals=new Map();if(day&&dayState.emp){const ids=[...new Set(allReturns.map(r=>r.sale_id).filter(Boolean))];for(let i=0;i<ids.length;i+=300){const rows=await fetchAll(()=>sb.from('sales').select('id,employee').in('id',ids.slice(i,i+300)).order('id'));for(const row of rows)originals.set(row.id,row.employee)}}
  const ret=allReturns.filter(r=>(!repState.loc||r.location_id===repState.loc)&&(!day||!dayState.emp||originals.get(r.sale_id)===dayState.emp)&&(!day||!dayState.pay||(r.pay_method||'none')===dayState.pay));
  const sums=sales.reduce((a,s)=>a+Number(s.total),0),returns=ret.reduce((a,r)=>a+Number(r.total),0);
  const tables=[{name:'مبيعات '+from+' إلى '+to,rows:[['الفاتورة','التاريخ','الفرع','مصدر البيع','البائع','كود البائع','العميل ID','قبل الخصم','الخصم','المبلغ','الدفع'],...sales.map(s=>[s.id,s.created_at,locName(s.location_id),SALE_CHANNELS[s.channel||'branch'],s.employee,s.seller_code,s.customer_id,Number(s.subtotal??s.total),Number(s.discount_amount||0),Number(s.total),PAY[s.pay_method]||s.pay_method])]},{name:'المرتجعات',rows:[['المرتجع','الفاتورة','التاريخ','الفرع','المبلغ'],...ret.map(r=>[r.id,r.sale_id,r.created_at,locName(r.location_id),Number(r.total)])]},{name:'ملخص',rows:[['البيان','القيمة'],['من',from],['إلى',to],['إجمالي المبيعات',sums],['المرتجعات',returns],['الصافي',Math.round((sums-returns)*100)/100]]}];
  if(all)return tables;
  if(!day){for(const [k,title] of [['mr','تقرير المنتجات'],['st','تقرير الموظفين'],['ex','المصروفات']]){const d=rp.d[k];if(d?.error)throw new Error('أحد التقارير لم يتحمل؛ أعد تحميل التقرير قبل تصديره.');const rows=(d?.data||[]).filter(r=>!repState.loc||r.location_id===repState.loc);if(rows.length){const keys=Object.keys(rows[0]);tables.push({name:title,rows:[exLabels(keys),...rows.map(r=>keys.map(k=>exCell(r[k]))) ]})}}}
  return tables;
}
function payrollExport(a){return [{name:'مرتبات '+payYm(a.year,a.month).slice(0,7),rows:[['الموظف','الوظيفة','الحالة','الأساسي','نسبة المبيعات','المكافآت','الخصومات والسلف','الصافي'],...(a.rows||[]).map(r=>[r.name,r.job,PAY_ST[r.status]?.[0]||'غير محدد',Number(r.base||0),Number(r.commission||0),Number(r.bonus||0),Number(r.deductions||0),Number(r.net||0)])]}]}
function employeeExport(st){
  const c=st.card,d=st.pay?.d,p=c.person,tables=[{name:'بيانات الموظف',rows:[['البيان','القيمة'],['الاسم',p.name],['الكود',p.employee_code],['الوظيفة',p.job_name],['الفرع',ppBranch(p)],['السنة',st.y],['الشهر',st.m]]},{name:'الحضور',rows:[['اليوم','الحضور','الانصراف','الساعات'],...(c.days||[]).map(a=>[a.day,a.in_at,a.out_at,Number(a.hours||0)])]},{name:'المبيعات اليومية',rows:[['اليوم','عدد الفواتير','الإجمالي'],...(c.daily||[]).map(r=>[r.day,Number(r.count),Number(r.total)])]},{name:'البونص والخصومات',rows:[['اليوم','النوع','المبلغ','البيان'],...(c.adjust||[]).map(a=>[a.day,a.kind==='bonus'?'بونص':'خصم',Number(a.amount),a.note])]}];
  if(d){const {plus,minus}=payLines(d);tables.push({name:'كشف المرتب',rows:[['البند','المبلغ'],...plus.map(([t,,v])=>[t,v]),...minus.map(([t,,v])=>[t,-v]),['الصافي',Number(d.net||0)]]},{name:'السلف',rows:[['اليوم','المبلغ','البيان'],...(d.advances||[]).map(a=>[a.day,Number(a.amount),a.note])]})}
  tables.push({name:'مسحوبات الموظف',rows:[['اليوم','المبلغ','البيان','الأصناف'],...(c.withdrawals||[]).map(a=>[a.day,Number(a.total||0),a.note,(a.items||[]).map(i=>i.name+' × '+i.qty).join('، ')])]});
  return tables;
}
function exportCenter(){
  if(!canAct("export_data"))return toast("غير مسموح بتصدير البيانات",true);
  const choices=[['financial','الحسابات وتفاصيل الفترة الكاملة',can('rep')],['fulfillment','تكليفات الصرف والتجهيز',!!S.me],['online','تقارير الأونلاين حسب المصدر',can('rep')||can('online_rep')],['onlineorders','طلبات الأونلاين',can('ord')],['sales','مبيعات ومرتجعات الفترة',can('rep')],['stock','كل أرصدة الفروع المسموح بها',can('all')||can('stock')],['products','كل الأصناف',can('prod')],['suppliers','الأصناف والأرصدة لكل مورد',can('sup')||can('all')],['customers','العملاء',can('cust')],['pay','كشف مرتبات الموظفين',isMgr()],['expenses','المصروفات',can('exp')]].filter(x=>x[2]);
  ppSheetOpen('مركز التصدير',`<h2>مركز التصدير</h2><p>اختار قائمة واحدة أو عدة قوائم؛ Excel يجمعها في ملف واحد بأوراق منفصلة.</p><label>من<input type="date" id="exfrom" value="${cairoDay(0).slice(0,8)}01"></label><label>إلى<input type="date" id="exto" value="${cairoDay(0)}"></label><div class="ex-all-select">${choices.map(([k,t])=>`<label><input type="checkbox" value="${k}" name="exkind"> ${t}</label>`).join('')}</div><button class="chip" id="excheckall">اختيار الكل</button><div class="muted">المرتبات للشهر المختار في «من». بيانات العملاء والموظفين متاحة حسب صلاحيات حسابك.</div>${ppButtons('تجهيز التصدير')}`);
  $('#excheckall').onclick=()=>document.querySelectorAll('[name=exkind]').forEach(c=>c.checked=true);
  $('#ppok').onclick=()=>{
    const kinds=[...document.querySelectorAll('[name=exkind]:checked')].map(e=>e.value),from=$('#exfrom').value,to=$('#exto').value;
    if(!kinds.length||!from||!to||from>to){toast('اختار القوائم وراجع الفترة',true);return}
    closeSheet();exportDialog(async()=>{
      const tables=[];const next=new Date(to+'T12:00:00Z');next.setUTCDate(next.getUTCDate()+1);const end=next.toISOString().slice(0,10);
      for(const kind of kinds){
        if(kind==='financial')tables.push(...finSheets(await wfRpc('app_finance_period',{p_from:from,p_to:to,p_location:null})));
        else if(kind==='fulfillment'){const t=await wfRpc('app_fulfillment_list',{p_mine:false,p_kind:null});tables.push(...wfSheets(t.filter(x=>{const d=ntDay(x.created_at);return d>=from&&d<=to})));}
        else if(kind==='online')tables.push(...wfReportSheets(await wfRpc('app_online_report',{p_from:from,p_to:to,p_channel:null})));
        else if(kind==='onlineorders'){const o=await wfRpc('app_online_list');tables.push(...wfOrderSheets(o.filter(x=>{const d=ntDay(x.placed_at);return d>=from&&d<=to})));}
        else if(kind==='stock'||kind==='suppliers'){
          await loadData();await LOADERS.inventorySups();
          const prods=await fetchAll(()=>sb.from('products').select('id,code,name,size_label,category,price,active').order('code'));
          if(kind==='stock')tables.push(...stockExport(prods.filter(p=>!isBundle(p.id)),myLocs()));
          else for(const sup of S.inventorySups.suppliers){const x=stockExport(prods.filter(p=>!isBundle(p.id)&&supplierMatch(p.id,sup.id)),myLocs())[0];tables.push({...x,name:'مورد '+sup.name})}
        }else if(kind==='pay')tables.push(...payrollExport(await ppRpc('app_pay_all',{p_year:+from.slice(0,4),p_month:+from.slice(5,7)})));
        else {
          const fields={sales:['sales','id,created_at,location_id,channel,employee,seller_code,customer_id,subtotal,discount_amount,total,pay_method,voided_at,void_reason'],products:['products','code,name,size_label,category,price,active,site_visible,image,description'],customers:['customers','code,name,phone,points_lifetime,cashback_balance'],expenses:['expenses','id,expense_date,location_id,kind,amount,details,recorded_by']};
          const [table,select]=fields[kind];let query=sb.from(table).select(select);
          if(kind==='sales')query=query.gte('created_at',ppInstant(from,'00:00')).lt('created_at',ppInstant(end,'00:00')).order('created_at').order('id');
          else if(kind==='expenses')query=query.gte('expense_date',from).lte('expense_date',to).order('expense_date').order('id');else query=query.order(kind==='customers'?'code':'code');
          const rows=await fetchAll(()=>query),keys=select.split(',');tables.push({name:choices.find(x=>x[0]===kind)[1],rows:[exLabels(keys),...rows.map(r=>keys.map(k=>exCell(r[k])))]});
          if(kind==='sales'){
            const returns=await fetchAll(()=>sb.from('returns').select('id,sale_id,created_at,location_id,total,status').gte('created_at',ppInstant(from,'00:00')).lt('created_at',ppInstant(end,'00:00')).order('created_at').order('id'));
            const rk=['id','sale_id','created_at','location_id','total','status'];tables.push({name:'سجل المرتجعات',rows:[exLabels(rk),...returns.map(r=>rk.map(k=>exCell(r[k])))]});
          }
        }
      }
      return tables;
    });
  };
}
