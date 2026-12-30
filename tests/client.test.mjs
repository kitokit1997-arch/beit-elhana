import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';import {JSDOM} from 'jsdom';
import {fileURLToPath} from 'node:url';import path from 'node:path';import os from 'node:os';
const root=fileURLToPath(new URL('..',import.meta.url));
const html=fs.readFileSync(root+'/pos/index.html','utf8');
const dom=new JSDOM(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),{url:'https://pos.example.test/',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window;w.matchMedia=()=>({matches:true,addEventListener(){},removeEventListener(){}});w.IntersectionObserver=class{observe(){}unobserve(){}disconnect(){}};w.scrollTo=()=>{};w.setInterval=()=>0;w.setTimeout=()=>0;w.requestAnimationFrame=()=>0;w.TextEncoder=TextEncoder;w.Blob=Blob;w.File=File;w.confirm=()=>true;w.document.fonts={ready:Promise.resolve(),load:async()=>[]};w.HTMLElement.prototype.scrollIntoView=function(){};
const ctx=dom.getInternalVMContext();
for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){if(!m[1].includes('src=')&&!m[1].includes('module'))vm.runInContext(m[2],ctx,{filename:'index-inline.js'})}
for(const f of ['ui','receipt','bill','operations','export','log','move','money','pay','people','cust','close','notif','rep','disc','od','admin','fulfillment'])vm.runInContext(fs.readFileSync(root+'/pos/'+f+'.js','utf8'),ctx,{filename:f+'.js'});
const run=s=>vm.runInContext(s,ctx);
run(`S.me={user_id:'11111111-1111-4111-8111-111111111111',role:'manager',name:'بائع اختبار',employee_code:'E000001',locs:['main']};S.loc='main';S.locs=[{id:'main',name:'فاميلي مول'}];S.prods=[{id:'prod-1',code:'001',name:'عسل قديم',size_label:'500 جم',category:'عسل',price:100,active:true}];S.byId=new Map(S.prods.map(p=>[p.id,p]));S.stock=new Map([['main|prod-1',4]]);S.inventorySups={suppliers:[{id:'sup-1',name:'مورد اختبار'}],items:[{supplier_id:'sup-1',product_id:'prod-1'}]};document.getElementById('root').innerHTML='<main id="main"><div class="pghead"></div><div id="selltools"></div></main><div id="cartbar"></div>';`);
run('mountSellTools()');assert.equal(w.document.querySelectorAll('#salechannel option').length,3);assert.ok(w.document.querySelector('#sellcustomer'));assert.ok(w.document.querySelector('#sellqr'));
run(`S.cust={id:'c1',name:'عميل اختبار',phone:'01012345678',code:'C000001'};mountSellTools()`);assert.match(w.document.querySelector('#sellcustinfo').textContent,/C000001/);
assert.equal(run(`supplierMatch('prod-1','sup-1')`),true);assert.equal(run(`supplierMatch('prod-1','missing')`),false);
run(`document.getElementById('main').innerHTML='<div class="pghead"></div>';vAll()`);assert.ok(w.document.querySelector('select')||w.document.querySelector('#af'));assert.match(w.document.querySelector('#af').textContent,/مورد اختبار/);assert.ok(w.document.querySelector('#af [data-export]'));
const invoice={id:'11111111-1111-4111-8111-111111111111',at:'2026-12-29T12:00:00Z',loc:'main',channel:'whatsapp',seller:'بائع اختبار',seller_code:'E000001',cust:{name:'عميل اختبار',phone:'01012345678',code:'C000001'},items:[{name:'عسل',qty:1,price:100}],sub:100,total:100,disc:0,pay:'cash'};
w.testInvoice=invoice;let rh=run('receiptHtml(testInvoice)');for(const v of ['بائع اختبار','E000001','عميل اختبار','01012345678','C000001','واتساب'])assert.ok(rh.includes(v),v+' missing from printed receipt');
let wa=decodeURIComponent(run('waLink(testInvoice)'));for(const v of ['E000001','01012345678','C000001'])assert.ok(wa.includes(v));
w.testInvoice.status='voided';w.testInvoice.void_reason='فاتورة تجربة';assert.match(run('receiptHtml(testInvoice)'),/فاتورة ملغاة/);
// Receipt RPC parser carries identities for any permitted seller, including a non-manager.
run(`S.me.role='branch'`);w.testBill={kind:'sale',id:'s',at:invoice.at,employee:'بائع',seller_code:'E123',cust_name:'عميل',cust_phone:'01012345678',cust_code:'C456',channel:'facebook',items:[],total:100};assert.equal(run('billRead(testBill,{})[0].seller_code'),'E123');assert.equal(run('billRead(testBill,{})[0].cust.code'),'C456');run(`S.me.role='manager'`);
// Salary mode configuration and advance action are rendered and submitted.
run(`ppRpc=async(n,args)=>n==='app_pay_get'?{current:{month:'2026-12-01',pay_mode:'daily',daily_rate:200,base:0,sale_pct:5,grace_min:15,track_from:'2026-12-01'},history:[],upcoming:[]}:{};`);
await run(`paySetup({user_id:'worker',name:'موظف'},{y:2026,m:12},async()=>{})`);assert.equal(w.document.querySelector('#pymode').value,'daily');assert.equal(w.document.querySelector('#pydaily').closest('label').hidden,false);assert.equal(w.document.querySelector('#pyb').closest('label').hidden,true);assert.equal(w.document.querySelector('#pya').disabled,true);
run(`closeSheet();advanceForm({user_id:'worker',name:'موظف'},{},async()=>{})`);assert.ok(w.document.querySelector('#avamount'));assert.ok(w.document.querySelector('#avday'));
run(`closeSheet();createPosProduct()`);assert.ok(w.document.querySelector('#npcode'));assert.match(w.document.querySelector('#sh').textContent,/مش هيظهر في متجر العملاء/);
const sheets=[{name:'تقرير الاختبار',rows:[['العميل','التليفون','الكود','المبلغ'],['عميل','01012345678','=1+1',123.45],['<script>','00123','+cmd',0]]}];w.testSheets=sheets;
const workbook=run('exWorkbook(testSheets)');fs.writeFileSync(path.join(os.tmpdir(),'beit-elhana-test-export.xlsx'),Buffer.from(await workbook.arrayBuffer()));
assert.equal(run(`stockExport(S.prods,S.locs)[0].rows[1][4]`),'مورد اختبار');
// Fulfillment screens: real dialogs and permission branches use a deterministic RPC double.
run(`closeSheet();S.me.role='branch';S.me.perms={};`);
assert.equal(run(`pageOk('tasks')`),true);assert.equal(run(`pageOk('dispatch_plan')`),false);assert.equal(run(`pageOk('online_rep')`),false);assert.equal(run(`ntAllowed()`),true);
assert.ok(run(`permKeys().includes('dispatch_plan')&&permKeys().includes('online_rep')`));
const wfTask={id:'task-1',task_no:1,kind:'transfer',from_name:'فاميلي مول',to_name:'فرع اختبار',from_location:'main',to_location:'branch',assigned_to:'11111111-1111-4111-8111-111111111111',assignee:'بائع اختبار',creator:'مدير',state:'queued',can_execute:true,can_plan:false,can_correct:false,created_at:invoice.at,items:[{id:'line-1',product_id:'prod-1',name:'عسل قديم',size_label:'500 جم',requested_qty:3,dispatched_qty:1,available:3}],events:[]};w.wfTestTask=wfTask;
run(`sb={rpc:async(n,p)=>({data:n==='app_fulfillment_list'?[wfTestTask]:n==='app_fulfillment_get'?wfTestTask:n==='app_fulfillment_config'?{warehouse:'main',assignee:S.me.user_id}:n==='app_fulfillment_people'?[{id:S.me.user_id,name:'بائع اختبار',code:'E000001'}]:n==='app_online_list'?[]:null,error:null})};`);
await run('vTasks()');assert.match(w.document.querySelector('#wflist').textContent,/فاميلي مول/);
await run(`wfOpenTask('task-1')`);assert.ok(w.document.querySelector('#wfall'));assert.equal(w.document.querySelector('[data-qty]').value,'2');assert.equal(w.document.querySelector('#wfreassign'),null);
run(`wfDispatchAsk(wfTestTask,null)`);assert.match(w.document.querySelector('#sh').textContent,/الصرف الفعلي/);assert.ok(w.document.querySelector('#ppok'));
wfTask.kind='order';wfTask.order={id:'o1',number:10,channel:'whatsapp',name:'عميل',phone:'01012345678',phone_alt:'01112345678',address:'شارع الاختبار',governorate:'القاهرة',subtotal:200,discount:10,shipping:74,total:264,status:'new'};
await run(`wfOpenTask('task-1')`);assert.equal(w.document.querySelector('#wfall'),null);assert.match(w.document.querySelector('#wfdetail').textContent,/اعتماد الإدارة/);
wfTask.order.status='confirmed';await run(`wfOpenTask('task-1')`);assert.match(w.document.querySelector('#wfall').textContent,/مع شركة الشحن/);
run(`closeSheet();S.me.role='manager';`);await run(`wfOnlineForm('facebook')`);assert.equal(w.document.querySelector('#wonchannel').value,'facebook');assert.equal(w.document.querySelectorAll('#wongov option').length,28);assert.ok(w.document.querySelector('#wonalt'));assert.ok(w.document.querySelector('#wongifts'));assert.match(w.document.querySelector('#sh').textContent,/بدون خصم مخزون/);
w.document.querySelector('#wonlines [data-product]').value='prod-1';w.document.querySelector('#wonlines [data-add]').click();assert.match(w.document.querySelector('#wontotal').textContent,/100/);
run('closeSheet();');await run('vOrders()');assert.ok(w.document.querySelector('#wfosource option[value=whatsapp]'));assert.ok(w.document.querySelector('#wfosource option[value=facebook]'));assert.ok(w.document.querySelector('#wfosource option[value=site]'));
assert.equal(run(`wfTracking({tracking_url:'javascript:alert(1)'})`),'');assert.ok(run(`wfTracking({tracking_url:'https://shipping.example.test/123'})`).includes('noopener'));
assert.equal(run(`wfSheets([wfTestTask])[0].rows[1][10]`),1);
// Parse every script, including the small public catalogue update.
for(const f of fs.readdirSync(root+'/pos').filter(f=>f.endsWith('.js')))new vm.Script(fs.readFileSync(root+'/pos/'+f,'utf8'),{filename:f});new vm.Script(fs.readFileSync(root+'/site/prices.js','utf8'));
dom.window.close();console.log('PASS: customer selection, sales sources, supplier filter, printed and WhatsApp receipt identity, daily pay UI, advance UI, POS product form, XLSX generation, assigned task permissions, dispatch dialogs, online intake forms and tracking links.');
