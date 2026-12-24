/* Кромка ламината: отделка до закалки и отделка после склейки. Владелец,
   29.09.2026: «CNC Shape Polish, закалка, ламинирование и после CNC Lami
   Polish»; вариант B — плиты режут с припуском 1/4″ (как одинарное стекло),
   первый проход сразу в чистовой размер, после склейки кромку только
   выравнивают. Внутри группы по-прежнему одна отделка. */
module.exports=async function({page,eq,ok}){
 console.log('lami-edges');const t=await page();
 await require('./optimization-fixture')(t.p);

 eq('ламинат 6+6: CNC Shape Polish + CNC Lami Polish на одной кромке — рез 1/4″ на кромку, маршрут CNC › HEAT › LAM › CNC «align only», обе работы в счёте; Arris + Lami — рез по лами, без «align only»; две отделки одной группы — ошибка',await t.p.evaluate(()=>{
  oqReset();
  const run=ops=>{
   const id=oqOrder(oqCustomer({legalName:'North Shore Windows'}));salesOrderEdit(id);
   const line=soDraft.lines[0],m=salesMakeupById(soDraft,line.makeupId),g=mm=>(DB.glassProduct||[]).find(x=>+x.thicknessMm===mm);
   const pn=salesDefaultPane(0);pn.category='laminated';['outer','inner'].forEach(k=>{pn.laminated[k].glassProductId=g(6).id;pn.laminated[k].thicknessMm=6;pn.laminated[k].heatTreatmentId='HT-FT';});
   m.unitType='single';m.panes=[normalizeSalesPane(pn,0)];m.cavities=[];soDraft.lines=[line];
   const s=salesLineGeometryShape(line);['A','B','C','D'].forEach(k=>{s.edgeOps[k]=ops.map(x=>shapeNormalizeOp({type:x}));});
   const plan=salesEffectiveCuttingPlan(line,salesLineGeometryShape(line),soDraft),r=salesPrintRoute(line,soDraft,salesLineGeometryShape(line),null);
   const charges=salesLineChargeRows(line).filter(x=>String(x.key).indexOf('EDGE:')===0).map(x=>x.key.split(':')[1]).join();
   soDraft=null;soEdit=null;
   return plan.valid?{cut:[plan.cutW-plan.finishedW,plan.cutH-plan.finishedH].join('x'),route:r.lites[0].stations.map(x=>x.code+(x.items&&x.items.length&&x.code!=='CUT'?'['+x.items.join('; ')+']':'')).join(' > '),charges}:{error:plan.reason};
  };
  return {cnc:run(['CNC Shape Polish','CNC Lami Polish']),flat:run(['Flat Polish','Lami Polish']),arris:run(['Rough Arris','Lami Polish']),
   plate:run(['Flat Polish','CNC Shape Polish']).error,lami:run(['Lami Polish','CNC Lami Polish']).error};
 }),{cnc:{cut:'0.5x0.5',route:'CUT > CNC[CNC Shape Polish] > HEAT[TEMPERING] > LAM[Lamination] > CNC[CNC Lami Polish · align only]',charges:'cncShapePolish,cncLamiPolish'},
  flat:{cut:'0.125x0.125',route:'CUT > POLISH[Flat Polish] > HEAT[TEMPERING] > LAM[Lamination] > POLISH[Lami Polish · align only]',charges:'flatPolish,lamiPolish'},
  arris:{cut:'0.125x0.125',route:'CUT > ARRIS[Rough Arris] > HEAT[TEMPERING] > LAM[Lamination] > POLISH[Lami Polish]',charges:'roughArris,lamiPolish'},
  plate:'Edge A: Rough Arris, Flat Polish and CNC Shape Polish are mutually exclusive finishes.',lami:'Edge A: Lami Polish and CNC Lami Polish are mutually exclusive finishes.'});

 eq('переключатель отделки: лами-полировка не снимает полировку плит, другая полировка плит заменяет прежнюю; «вся кромка» видит обе',await t.p.evaluate(()=>{
  const names=l=>l.map(o=>o.type).join('+');
  const a=shapeTogglePrimaryFinish([shapeNormalizeOp({type:'CNC Shape Polish'})],'CNC Lami Polish',true),b=shapeTogglePrimaryFinish(a,'Flat Polish',true),c=shapeTogglePrimaryFinish(b,'Lami Polish',true);
  return {a:names(a),b:names(b),c:names(c),has:[shapeEdgeHasFinish(c,'Flat Polish'),shapeEdgeHasFinish(c,'Lami Polish'),shapeEdgeHasFinish(c,'CNC Lami Polish')].join()};
 }),{a:'CNC Shape Polish+CNC Lami Polish',b:'CNC Lami Polish+Flat Polish',c:'Flat Polish+Lami Polish',has:'true,true,false'});

 eq('таблица припуска: CNC Shape Polish по плите ламината — 1/4″; сохранённое заводское 1/16 правится, своё значение цеха остаётся',await t.p.evaluate(()=>{
  const seed=DB.edgeAllowance.filter(r=>/^ALW-CNCSHAPEPOLISH-LAMI/.test(r.id)).map(r=>r.allowance).join();
  const old=JSON.parse(JSON.stringify(DB));old.dataFix=4;
  old.edgeAllowance.find(r=>r.id==='ALW-CNCSHAPEPOLISH-LAMI-3-6').allowance='1/16';old.edgeAllowance.find(r=>r.id==='ALW-CNCSHAPEPOLISH-LAMI-8-1000').allowance='3/32';
  const next=prepareImportedState(old);
  return {seed,fixed:next.edgeAllowance.find(r=>r.id==='ALW-CNCSHAPEPOLISH-LAMI-3-6').allowance,own:next.edgeAllowance.find(r=>r.id==='ALW-CNCSHAPEPOLISH-LAMI-8-1000').allowance,fix:next.dataFix};
 }),{seed:'1/4,1/4',fixed:'1/4',own:'3/32',fix:14});

 /* Лами-полировка — по стеклу (владелец 15.12.2026: «для стекла 10 мм ставка будет 0.38, для 12 — 0.42», «каждое по своей цене
    базово»): ставка панели по толщине её стекла, за дюйм их сумма. Одна цена на любую толщину — как прежде, тот же ключ строки
    (сохранённый заказ находит свою ставку). Раньше банд брался по толщине пакета: 6+6 (12.76) — 0.84, 10+10 — без цены. */
 eq('Lami Polish: ставка — сумма по стёклам по их толщине; одна цена — как прежде, ключ тот же',await t.p.evaluate(()=>{
  oqReset();const row=DB.serviceRate.find(x=>x.id==='lamiPolish'),keep=JSON.parse(JSON.stringify(row.tiers)),g=mm=>(DB.glassProduct||[]).find(x=>+x.thicknessMm===mm);
  const price=set=>{
   const id=oqOrder(oqCustomer({legalName:'North Shore Windows'}));salesOrderEdit(id);
   const line=soDraft.lines[0],m=salesMakeupById(soDraft,line.makeupId),pn=salesDefaultPane(0);pn.category='laminated';
   const sides=['outer','m1','m2','inner'].filter((k,i,all)=>set.length===4||k==='outer'||k==='inner'||(set.length===3&&k==='m1'));
   sides.forEach((k,i)=>{pn.laminated[k]=Object.assign({},pn.laminated.outer||{},{glassProductId:g(set[i]).id,thicknessMm:set[i],heatTreatmentId:'HT-FT'});});
   m.unitType='single';m.panes=[normalizeSalesPane(pn,0)];m.cavities=[];soDraft.lines=[line];
   const s=salesLineGeometryShape(line);['A','B','C','D'].forEach(k=>{s.edgeOps[k]=[shapeNormalizeOp({type:'Lami Polish'})];});
   const r=salesLineChargeRows(line).filter(x=>/^EDGE:lamiPolish/.test(x.key)).map(x=>[x.key,salesChargePricingState(line,x,soDraft).catalogRate]);
   soDraft=null;soEdit=null;return r[0];
  };
  const sets=[[6,6],[10,10],[12,12],[6,10],[6,6,6],[10,10,10,10]],flat=sets.map(price);
  row.tiers=[{id:'6',to:7,price:.28},{id:'8-10',from:8,to:11,price:.38},{id:'12-19',from:12,to:19,price:.42}];touch();
  const tiers=sets.map(price);row.tiers=keep;touch();
  return {flat,tiers};
 }),{flat:[['EDGE:lamiPolish:flatx2',0.56],['EDGE:lamiPolish:flatx2',0.56],['EDGE:lamiPolish:flatx2',0.56],['EDGE:lamiPolish:flatx2',0.56],['EDGE:lamiPolish:flatx3',0.84],['EDGE:lamiPolish:flatx4',1.12]],
  tiers:[['EDGE:lamiPolish:6x2',0.56],['EDGE:lamiPolish:8-10x2',0.76],['EDGE:lamiPolish:12-19x2',0.84],['EDGE:lamiPolish:6+8-10x2',0.66],['EDGE:lamiPolish:6x3',0.84],['EDGE:lamiPolish:8-10x4',1.52]]});
 /* Аудит 15.12.2026, пункт 4: заказ сохранили при одной цене Lami Polish, потом в Data включили цены по толщине — сумма
    сохранённого заказа та же и после заметки с Save; новые ставки — только по Update prices (10+10: 0.56 → 0.76 за дюйм). */
 eq('Lami Polish: сохранённые 6+6, 10+10, 6+6+6 держат сумму, когда в Data включили цены по толщине, и после Save; Update prices — по новым',await t.p.evaluate(()=>{
  window.confirm=()=>true;
  oqReset();
  const row=DB.serviceRate.find(x=>x.id==='lamiPolish'),keep=JSON.parse(JSON.stringify(row.tiers)),g=mm=>(DB.glassProduct||[]).find(x=>+x.thicknessMm===mm);
  const save=()=>{if(!salesOrderSave())throw new Error(salesOrderErrorBox().textContent);};
  const make=set=>{
   const id=oqOrder(oqCustomer({legalName:'North Shore Windows'}));
   salesDraftDrop();
   salesOrderEdit(id);
   const line=soDraft.lines[0],m=salesMakeupById(soDraft,line.makeupId),pn=salesDefaultPane(0);
   pn.category='laminated';
   const sides=['outer','m1','m2','inner'].filter(k=>k==='outer'||k==='inner'||(set.length===3&&k==='m1'));
   sides.forEach((k,i)=>{pn.laminated[k]=Object.assign({},pn.laminated.outer||{},{glassProductId:g(set[i]).id,thicknessMm:set[i],heatTreatmentId:'HT-FT'});});
   m.unitType='single';
   m.panes=[normalizeSalesPane(pn,0)];
   m.cavities=[];
   soDraft.lines=[line];
   const s=salesLineGeometryShape(line);
   ['A','B','C','D'].forEach(k=>{s.edgeOps[k]=[shapeNormalizeOp({type:'Lami Polish'})];});
   save();
   salesDraftDrop();
   return id;
  };
  const total=id=>Math.round(salesOrderCommercialTotals(salesRecord(id)).grand*100)/100;
  const again=(id,fn)=>{salesOrderEdit(id);fn();save();salesDraftDrop();return total(id);};
  const ids=[[6,6],[10,10],[6,6,6]].map(make),saved=ids.map(total);
  /* Записанные количества строк (line.measure) держат прежние ключи ставок до Update prices — сверку «записанное =
     расчёт по фигуре» на это время выключаем, как в test/order-keeps.js (Count by). */
  const guard=window.GF_SCOPE_CHECK;
  window.GF_SCOPE_CHECK=false;
  row.tiers=[{id:'6',to:7,price:.28},{id:'8-10',from:8,to:11,price:.38},{id:'12-19',from:12,to:19,price:.42}];
  touch();
  const kept=ids.map((id,i)=>total(id)===saved[i]);
  const note=ids.map((id,i)=>again(id,()=>{soDraft.notes='Call before delivery';})===saved[i]);
  const update=ids.map((id,i)=>Math.sign(again(id,()=>salesUpdatePrices())-saved[i]));
  row.tiers=keep;
  touch();
  window.GF_SCOPE_CHECK=guard;
  return {kept,note,update};
 }),{kept:[true,true,true],note:[true,true,true],update:[0,1,0]});
 eq('без ошибок страницы',t.errs,[]);
 await t.c.close();
};
