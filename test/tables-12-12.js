/* Правки владельца 12.12.2026: таблицы «как Sales» по месту и Muntin в Data.
   - Колонки встают по месту (вариант Б): таблица на всю ширину, Customer целиком, заголовки без «…»; остаток —
     текстовым колонкам, не одной Customer в 654 px; числа справа; × строки не режется «…»; поля карточки одной высоты.
   - Итог внизу: счёт строк — выбор Number (Count по умолчанию, None — пусто), своя клетка под своим заголовком.
   - Фурнитура: без дерева над таблицей, Models · фильтр · + New одной строкой, вырез — словом.
   - Muntin: профили в Data (Muntin bars), Count by у работы, цена — прайс клиента → профиль → Works.
   - Справочники вместо кода: причины склада Add / Remove, действия NCR (Remake order закреплено), цвета фрита. */
module.exports=async function({page,eq}){
 console.log('tables and muntin 12.12');const t=await page(undefined,{width:1900,height:930}),p=t.p;
 await require('./optimization-fixture')(p);

 eq('Optimize: таблица на всю ширину, Customer целиком, заголовки без «…», Customer не забирает весь остаток',await p.evaluate(()=>{
  oqReset();['Bayview Architectural Glass Limited','Clearview Doors & Windows','Apex'].forEach(n=>oqOrder(oqCustomer({legalName:n})));
  tab='optimization';optimizationTab='all';render();
  const tb=document.querySelector('#app table.sl-table'),ths=[...tb.tHead.rows[0].cells],ci=ths.findIndex(th=>th.dataset.cwKey==='customer');
  const cut=[...tb.tBodies[0].rows].some(r=>r.cells[ci]&&r.cells[ci].scrollWidth>r.cells[ci].clientWidth+1);
  const head=ths.some(th=>{const l=th.querySelector('[data-cw-label]');return l&&l.scrollWidth>l.clientWidth+1;});
  return {full:Math.abs(tb.getBoundingClientRect().width-tb.parentElement.clientWidth)<=2,customerCut:cut,headCut:head,
   customerShare:ths[ci].getBoundingClientRect().width<tb.getBoundingClientRect().width*0.3};
 }),{full:true,customerCut:false,headCut:false,customerShare:true});

 eq('итог внизу: счёт — у Number (Count), своя клетка под заголовком; None — пусто; Count обратно',await p.evaluate(()=>{
  tab='optimization';optimizationTab='all';render();
  const look=()=>{const f=document.querySelector('#app [data-foot-count]'),ths=[...document.querySelector('#app table.sl-table').tHead.rows[0].cells];
   return f?{word:f.querySelector('small').textContent,span:f.colSpan,under:ths[f.cellIndex]&&ths[f.cellIndex].dataset.cwKey,tip:/order/.test(f.title)}:null;};
  const on=look();salesListSetCalc('number','none');const off=look();salesListSetCalc('number','count');
  return {on,off,back:!!look()};
 }),{on:{word:'Count',span:1,under:'number',tip:true},off:null,back:true});

 eq('Data → Setup: числа справа под заголовком, × строки целиком (без «…»), поля формы одной высоты',await p.evaluate(()=>{
  tab='masterdata';mdSetTab('setup');render();
  const n=document.querySelector('[data-setup-cards] td.n'),acts=document.querySelector('[data-setup-cards] td.sl-row-acts');
  const grid=[...document.querySelectorAll('[data-md-setup] .grid')].find(g=>g.querySelector('select'));
  const hs=grid?new Set([...grid.querySelectorAll(':scope>div>input,:scope>div>select')].map(x=>Math.round(x.getBoundingClientRect().height))).size:0;
  return {right:getComputedStyle(n).textAlign,acts:getComputedStyle(acts).textOverflow,heights:hs};
 }),{right:'right',acts:'clip',heights:1});

 eq('фурнитура: дерева нет, Models · фильтр · + New одной строкой, в таблице вырез словом, картинки нет',await p.evaluate(()=>{
  tab='masterdata';mdSetTab('hardware');render();
  const head=document.querySelector('[data-md-hw-models]'),row=document.querySelector('tr[data-md-row="hardwareModel:hw-hinge-gen037"]');
  return {tree:!!document.querySelector('[data-md-hw-tree]'),head:!!(head&&head.querySelector('h3')&&head.querySelector('select')&&head.querySelector('button.pri')),
   pic:!!row.querySelector('svg'),cut:row.querySelector('[data-md-hw-cut]').textContent};
 }),{tree:false,head:true,pic:false,cut:'Edge notch'});

 eq('Muntin bars: 4 заводских профиля в Data, чертёж берёт их оттуда; свой профиль — в выборе; выключенный старая форма видит',await p.evaluate(()=>{
  const ids=DB.muntinBar.map(b=>b.id);
  DB.muntinBar.push(normalizeMuntinBar({id:'MB-QA',name:'Bronze 3/4″',faceWidthIn:0.75,depthIn:0.25,exteriorColor:'Bronze'}));muntinBarsSync();
  const mine=MUNTIN_BARS.some(x=>x.id==='MB-QA'&&x.faceWidthIn===0.75);
  DB.muntinBar.find(b=>b.id==='mb100_black').active=false;muntinBarsSync();
  const off=muntinProduct('mb100_black').id,pick=MUNTIN_BARS.filter(x=>x.enabled!==false).map(x=>x.id).includes('mb100_black');
  DB.muntinBar=DB.muntinBar.filter(b=>b.id!=='MB-QA');DB.muntinBar.find(b=>b.id==='mb100_black').active=true;muntinBarsSync();
  return {ids,mine,off,pick};
 }),{ids:['mb058_white','mb058_black','mb058_black_white','mb100_black'],mine:true,off:'mb100_black',pick:false});

 eq('Count by работы Muntin: деления, бары, юнит, футы бара; цена профиля главнее Works, прайс клиента — главнее профиля',await p.evaluate(()=>{
  tab='sales';render();salesOrderNew();soDraft.lines=[];
  salesExcelPasteText('1\t48\t36\tX',0);salesExcelApply();
  const line=soDraft.lines[0],m=salesMakeupById(soDraft,line.makeupId);m.unitType='double';salesSelectMakeup(m.id);
  salesShapeByRef(line.shapeRef).muntin=shapeNormalizeMuntin({enabled:true,productId:'mb058_black',verticalBars:2,horizontalBars:1});
  const w=DB.serviceRate.find(r=>r.id==='muntinSection'),row=()=>{const x=salesLineChargeRows(line).find(r=>String(r.key).indexOf('MUNTIN')===0);return x?[x.label,x.basis,x.unit,x.catalogRate]:[];};
  const out={};['sections','bars','unit'].forEach(k=>{w.countBy=k;Object.assign(w,normalizeServiceRate(w));out[k]=row();});
  w.countBy='length';Object.assign(w,normalizeServiceRate(w));const len=row();out.length=[len[0],len[1]>8&&len[1]<12,len[2]];
  delete w.countBy;Object.assign(w,normalizeServiceRate(w));
  const bar=DB.muntinBar.find(b=>b.id==='mb058_black');bar.salePrice=6;out.own=row()[3];bar.salePrice=null;out.works=row()[3];
  return out;
 }),{sections:['Muntin sections',6,'pc',4.5],bars:['Muntin bars',3,'pc',4.5],unit:['Muntin',1,'pc',4.5],length:['Muntin bar length',true,'ft'],own:6,works:4.5});

 eq('причины склада в Data: старый список доливается Add и Remove; у прихода — Opening stock, у списания — Damaged',await p.evaluate(()=>{
  DB.stockReason=[{id:'SR-01',name:'Miscount',active:true},{id:'SR-07',name:'Other',active:true}];normalizeStockReasons();
  const add=stockReasonsActive('add'),rem=stockReasonsActive('remove'),cnt=stockReasonsActive('count');
  const id=DB.stockReason.find(r=>r.name==='Miscount').id;stockReasonSetUse(id,'add',true);
  return {add:add.includes('Opening stock')&&add.includes('Other'),remove:rem.includes('Damaged')&&rem.includes('Broken on rack'),count:cnt.join(','),set:stockReasonsActive('add').includes('Miscount')};
 }),{add:true,remove:true,count:'Miscount,Other',set:true});

 eq('действия NCR в Data: Remake order закреплено, своё действие — в выборе, выключенное — нет',await p.evaluate(()=>{
  normalizeNcrActions();const fixed=[ncrActionRename('NA-REMAKE','Remake'),ncrActionSetActive('NA-REMAKE',false)].every(Boolean);
  ncrActionAdd('Discount');const own=ncrActionsActive().includes('Discount');
  const d=DB.ncrAction.find(a=>a.name==='Discount');ncrActionSetActive(d.id,false);
  return {first:DB.ncrAction[0].name,fixed,own,off:ncrActionsActive().includes('Discount')};
 }),{first:'Remake order',fixed:true,own:true,off:false});

 eq('цвета фрита — в карточке вида Frit; цвет заказа, которого нет в списке, остаётся в выборе',await p.evaluate(()=>{
  const f=DB.fritProduct.find(x=>x.id==='FRIT-CERAMIC'),was=fritColors('FRIT-CERAMIC').join(',');
  f.colors=['White','Acid Etched','Black'];const now=fritColors('FRIT-CERAMIC').join(',');
  const opts=salesFritColorOptions('FRIT-CERAMIC','Gray');f.colors=['White','Acid Etched'];
  return {was,now,kept:/value="Gray"/.test(opts)};
 }),{was:'White,Acid Etched',now:'White,Acid Etched,Black',kept:true});
 eq('приход: Opening stock подставляется, пока она включена; выключили в Data — причину выбирают, чужую и выключенную склад не пишет',await p.evaluate(()=>{
  const keep=JSON.parse(JSON.stringify(DB.stockReason)),r=DB.stockReason.find(x=>x.name==='Opening stock');DB.glassSheet=[normalizeGlassSheet({productCode:'6CLEAR',supplier:'Vitro',sheetWIn:130,sheetHIn:96,availability:'stock'})];touch();tab='inventory';
  invMoveOpen('','add');const on=invMoveDraft.reason;r.active=false;invMoveOpen('','add');const off=invMoveDraft.reason;invMoveDraft=null;
  const key='6CLEAR|130x96',found=invAdd(key,3,'Found','').ok,n=DB.inventoryEvent.length,bad=[invAdd(key,1,'Opening stock','').error,invAdd(key,1,'Damaged','').error,invWriteOff(key,1,'qwerty','').error,DB.inventoryEvent.length-n];
  DB.stockReason=keep;touch();return {on,off,found,bad};
 }),{on:'Opening stock',off:'',found:true,bad:['Choose a reason.','Choose a reason.','Choose a reason.',0]});

 await t.c.setDefaultTimeout(30000);await p.setViewportSize({width:1280,height:930});
 eq('окно 1280: таблица шире места — заголовки целые за счёт колонок шире своего текста, ширина таблицы та же; Size в Shipping целиком',await p.evaluate(async()=>{
  oqReset();['Bayview Architectural Glass Limited','Clearview Doors & Windows'].forEach(n=>{const id=oqOrder(oqCustomer({legalName:n}));salesDraftDrop();oqThrough(id,'ready');});
  const look=()=>{const tb=document.querySelector('#app table[data-cw-table]'),ths=[...tb.tHead.rows[tb.tHead.rows.length-1].cells];return {tb,heads:ths.filter(th=>{const l=th.querySelector('[data-cw-label]');return l&&l.scrollWidth>l.clientWidth+1;}).map(th=>th.dataset.cwKey),i:ths.findIndex(th=>th.dataset.cwKey==='size')};};
  tab='shipping';optimizationSetTab('ready');render();
  /* Сбой «Size обрезан» (CI main 15.12.2026) был не от времени: сетка Shipping давала карточке распереться под таблицу,
     подгонка мерила место 1222 px при настоящих 1134 (styles/shipping.css). Ожидание до 3 с осталось запасом. */
  const cut=a=>[...a.tb.tBodies[0].rows].some(r=>r.cells[a.i]&&r.cells[a.i].scrollWidth>r.cells[a.i].clientWidth+1);
  let a,size=true;for(let i=0;i<50&&size;i++){await new Promise(r=>setTimeout(r,60));a=look();size=cut(a);}
  return {heads:a.heads,size};
 }),{heads:[],size:false});
 await t.c.close();
};
