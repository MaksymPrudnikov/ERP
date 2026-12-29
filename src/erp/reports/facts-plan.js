/* =====================================================================
   reports/facts-plan  ·  facts-1.0
   План раскроя против факта и склад сейчас — для Reports.
   IN : раскрой батча (DB.cutPlan), листы по скану резчика (invCutSheets),
        лопнувшие листы (invBreaks), стекло батча и разбитое стекло (сканы
        broken), склад листов, обрезков, расходников и Stock items
   OUT: repPlanFacts() — строка: батч × стекло; repPlanJoin(rows) — та же строка из работы и архива; repStockFacts() — строка:
        позиция склада сейчас
   Правило: файл ничего не рисует.

   Владелец, 03.11.2026: «все переменные — что было реально, а что было
   оптимизировано, чтобы выявлять проблемы и решать их». Лопнувший лист — не
   порезанный, это другой раздел: в «порезано» и в отход по факту не идёт.
   · План — раскрой батча: листы, ft² листов, годное (used), отход (net).
   · Факт — листы, порезанные по скану (первый рез с листа), их ft²;
     годное — стекло батча, порезанное и не разбитое (Recut — своей
     колонкой); отход по факту — ft² порезанных листов минус годное.
   · Батч, из которого часть заказов ушла в архив: сканы лежат в двух местах, и каждая часть видит свои листы. Строка несёт, какие листы
     порезаны (cutList) и какое стекло разбито (badList), и части складываются без повторов (29.12.2026: из 12 446 листов года в отчёте
     оставалось 8 867; «архив считать везде» — владелец, 28.12.2026).
   ===================================================================== */
let repPlanCache={stamp:'',rows:null};
function repPlanFacts(){
 const stamp=readMemo('repPlanStamp',[DB.glassBatch,DB.cutPlan,DB.sheetBreak,DB.stationScan],()=>{
  const b=(DB.glassBatch||[]).map(x=>{let cut=0;x.items.forEach(i=>{if(i.cutStartedAt)cut++;});return x.number+':'+x.items.length+':'+cut;}).join(',');
  let undone=0;(DB.stationScan||[]).forEach(s=>{if(s.undoneAt)undone++;});
  return [b,(DB.cutPlan||[]).map(p=>p&&p.batch+(p.at||'')+(p.reset?'R':'')).join(','),(DB.sheetBreak||[]).length,(DB.stationScan||[]).length,undone].join('|');
 });
 if(repPlanCache.stamp===stamp&&repPlanCache.rows)return repPlanCache.rows;
 const rows=new Map(),row=(batch,glass)=>{const k=batch+'|'+glass;let r=rows.get(k);
  if(!r){const g=glassProductByCode(glass);rows.set(k,r={id:k,batch,glass,mm:g&&g.thicknessMm||null,at:'',built:'',cutAt:'',person:'',status:'',planSheets:0,planFt2:0,glassFt2:0,planWaste:0,
   cutSheets:0,cutFt2:0,brokenSheets:0,brokenFt2:0,goodFt2:0,recutFt2:0,recutN:0,cuts:new Map(),bad:new Map(),cutAll:0});}
  return r;};
 const byNo=new Map();(DB.glassBatch||[]).forEach(b=>{if(!byNo.has(b.number))byNo.set(b.number,b);});
 (DB.cutPlan||[]).forEach(p=>{if(!p||p.reset||!Array.isArray(p.groups))return;const b=byNo.get(p.batch);if(!b)return;
  p.groups.forEach(g=>{const r=row(p.batch,g.glass);r.at=r.built=b.createdAt||p.at||'';r.status=SHEET_USAGE_STATUS[glassBatchStatus(b)]||'';
   g.sheets.forEach(s=>{const z=s.size||g.sheet||{};r.planSheets++;r.planFt2+=cutArea(z.w,z.h);r.glassFt2+=+s.used||0;r.planWaste+=+s.net||0;});});});
 if(typeof invCutSheets==='function')invCutSheets().forEach(s=>{if(!s.batch)return;row(s.batch,s.glass).cuts.set(s.id.slice(s.batch.length+1),{at:s.at||'',by:s.by||'',ft:s.w&&s.h?s.w*s.h/144:0});});
 if(typeof invBreaks==='function')invBreaks(true).forEach(({x,size})=>{if(x.undoneAt||!x.batch)return;const r=row(x.batch,x.glass);r.brokenSheets++;r.brokenFt2+=size?size.w*size.h/144:0;});
 /* Годное — порезанное стекло батча без разбитого; разбитое — Recut. */
 const broken=new Set();(DB.stationScan||[]).forEach(s=>{if(s.broken&&!s.undoneAt)broken.add(s.piece);});
 byNo.forEach(b=>glassBatchActiveItems(b).forEach(i=>{if(!i.cutStartedAt)return;const sn=(b.parts[i.part]||{}).snapshot||{},code=sn.glass||'';if(!rows.has(b.number+'|'+code))return;
  const r=rows.get(b.number+'|'+code),a=sn.width>0&&sn.height>0?sn.width*sn.height/144:0;r.cutAll+=a;if(broken.has(i.piece))r.bad.set(i.piece,a);}));
 const f=v=>Math.round(v*100)/100,out=[...rows.values()].map(r=>{
  const {cuts,bad}=r;delete r.cuts;delete r.bad;
  return repPlanSum(Object.assign(r,{planFt2:f(r.planFt2),glassFt2:f(r.glassFt2),planWaste:f(r.planWaste),brokenFt2:f(r.brokenFt2)}),cuts,bad);
 });
 repPlanCache={stamp,rows:out};
 return out;
}
/* Факт строки — из порезанных листов и разбитого стекла. cutAll — ft² всего порезанного стекла батча: её помнит сам батч, архив её не делит. */
function repPlanSum(r,cuts,bad){
 const f=v=>Math.round(v*100)/100,who=new Map(),list=[...cuts].sort((a,b)=>a[1].at.localeCompare(b[1].at));let ft=0,recut=0;
 list.forEach(([,c])=>{ft+=c.ft;if(c.by)who.set(c.by,(who.get(c.by)||0)+1);});bad.forEach(a=>{recut+=a;});
 const top=[...who].sort((a,b)=>b[1]-a[1])[0],cutAt=list.length?list[0][1].at:'',good=Math.max(0,r.cutAll-recut);
 return Object.assign(r,{cutAt,cut:repDay(cutAt),person:top?top[0]:'',cutSheets:list.length,cutFt2:f(ft),goodFt2:f(good),recutFt2:f(recut),recutN:bad.size,diffSheets:list.length-r.planSheets,
  actualWaste:f(Math.max(0,ft-good-recut)),cutDone:list.length?1:0,cutList:list.map(([k,c])=>[k,c.at,c.by,c.ft].join('\t')).join('\n'),badList:[...bad].map(([k,a])=>k+'\t'+a).join('\n')});
}
/* Одна строка из частей батча: работа и архив, несколько месяцев архива. Строка одна — как есть; входные строки не меняются (они в памяти отчёта). */
function repPlanJoin(rows){
 const m=new Map(),read=(r,k)=>String(r[k]||'').split('\n').filter(Boolean).map(x=>x.split('\t'));
 rows.forEach(r=>{const l=m.get(r.id);if(l)l.push(r);else m.set(r.id,[r]);});
 return [...m.values()].map(l=>{
  if(l.length===1)return l[0];
  const cuts=new Map(),bad=new Map();
  l.forEach(r=>{read(r,'cutList').forEach(([k,at,by,ft])=>{const was=cuts.get(k);if(!was||at<was.at)cuts.set(k,{at,by,ft:+ft});});read(r,'badList').forEach(([k,a])=>bad.set(k,+a));});
  return repPlanSum(Object.assign({},l[0],{cutAll:Math.max(...l.map(r=>+r.cutAll||0))}),cuts,bad);
 });
}
/* Склад сейчас: листы, обрезки на полке, расходники, Stock items — всё на
   складе одной таблицей. */
function repStockFacts(){
 const out=[],size=(w,h)=>w&&h?frac16(Math.max(w,h))+' × '+frac16(Math.min(w,h))+'″':'—';
 if(typeof invSheetRows==='function')invSheetRows().forEach(r=>{const ft=r.w&&r.h?r.w*r.h/144:0;
  out.push({id:'S|'+r.key,kind:'Sheet',material:r.code,glass:r.code,mm:r.mm,size:size(r.w,r.h),unit:'sheets',status:r.status,onHand:r.onRack,free:r.free,reserved:r.reserved,onOrder:r.onOrder,min:r.min,ft2:Math.round(r.onRack*ft*100)/100,pcs:r.onRack});});
 if(typeof invOffcutRows==='function')invOffcutRows().forEach(o=>{if(!['On rack','In batch'].includes(o.status))return;
  out.push({id:'O|'+o.id,kind:'Offcut',material:o.glass,glass:o.glass,mm:o.mm||null,size:size(o.w,o.h),unit:'pcs',status:o.status,onHand:1,free:o.status==='On rack'?1:0,reserved:o.status==='In batch'?1:0,onOrder:0,min:null,ft2:o.area||0,pcs:1});});
 if(typeof consRows==='function')consRows().forEach(r=>{if(r.off)return;
  out.push({id:'C|'+r.key,kind:r.group||'Consumable',material:r.name,glass:'',mm:null,size:'',unit:r.unit||'',status:r.status||'',onHand:r.onHand,free:r.free,reserved:r.reserved,onOrder:r.onOrder||0,min:r.min==null?null:r.min,ft2:0,pcs:0});});
 if(typeof sinvBuild==='function')sinvBuild().forEach(r=>{if(r.off)return;
  out.push({id:'I|'+r.id,kind:'Stock item',material:r.name,glass:'',mm:null,size:r.measures||'',unit:'pcs',status:r.status||'',onHand:r.onHand,free:r.available,reserved:r.reserved,onOrder:r.onOrder||0,min:r.min==null?null:r.min,ft2:0,pcs:r.onHand});});
 return out;
}
