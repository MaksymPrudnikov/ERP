/* Сохранённый заказ держит записанное, батч режет как на экране (аудит 13.12.2026, три проверяющих).
   - Рез: у 2D sketch с внутренним углом и у стекла с отступом батч и файлы Maver / Disai шли по самой фигуре, внутрь
     стекла, а Cutting Shape показывал прямую. Теперь везде внешняя оболочка. Стекло с отступом у скруглённой фигуры
     строится (раньше «inset is larger than the glass» или чужой контур).
   - Свой профиль Muntin после F5 становился Black 5/8″, убранный из карточки цвет фрита — White.
   - Заметка в заказе после смены Count by меняла сумму. Способ счёта записан в строке рядом со ставкой.
   - Профиль, изменённый на другом компьютере, виден чертежу без F5. */
module.exports=async function({page,eq}){
 console.log('saved order keeps');const t=await page(undefined,{width:1600,height:930}),p=t.p;
 const fixture=()=>require('./optimization-fixture')(p);await fixture();

 eq('рез батча = Cutting Shape: 2D sketch с углом внутрь, L и скругление с отступом у второго стекла; в файлах станков нет точки внутри стекла',await p.evaluate(()=>{
  window.confirm=()=>true;oqReset();DB.shapeDef=[];DB.glassSheet=[normalizeGlassSheet({productCode:'6CLEAR',supplier:'Vitro',sheetWIn:96,sheetHIn:130,availability:'stock'})];
  const concave=P=>{const o=fabSignedArea(P)>=0?1:-1;return P.filter((_,i)=>shapeConcaveVertex(P,i,o)).length;},r3=P=>P.map(q=>q.map(x=>+x.toFixed(3)));
  const holds=x=>x.finishedPoints.every(q=>fabPointInPoly(q,x.cuttingPoints)||fabPointPolyDistance(q,x.cuttingPoints)<1e-6);
  const order=(unit,make)=>{
   tab='configurators';openShapeNew('rectangle');sDraft.w='40';sDraft.h='40';make();const def=JSON.parse(JSON.stringify(sDraft));cancelShapeEdit();
   const id=oqOrder(oqCustomer());salesDraftDrop();salesOrderEdit(id);salesSelectMakeup(soDraft.makeups[0].id);salesSetUnitType(unit);soDraft.makeups[0].panes.forEach(x=>{x.heatTreatmentId='HT-AN';});
   const l=normalizeSalesOrderLine({makeupId:soDraft.makeups[0].id,width16:640,height16:640,qty:1,mark:'M1'});def.id='QA-'+id;def.ownerLineId=l.id;DB.shapeDef.push(normalizeShapeDef(def));l.shapeRef=normalizeShapeRef({id:def.id,revision:def.revision||0});
   soDraft.lines=[l];salesLineChargeRows(l).forEach(r=>{salesEnsureChargePricing(l,r).orderRate=0.013;});if(!salesOrderSave())throw new Error(salesOrderErrorBox().textContent);salesDraftDrop();
   const o=salesRecord(id);return {o,def:salesShapeByRef(o.lines[0].shapeRef),plan:salesEffectiveCuttingPlan(o.lines[0],null,o)};
  };
  const inset=ids=>{sDraft.lites={1:{inset:Object.fromEntries(ids.map(i=>[i,'1/2']))}};sDraft=normalizeShapeDef(sDraft);};
  const V=order('single',()=>{const s=ShapeSketch.empty(),Q=[[0,0],[40,0],[40,40],[20,26],[0,40]].map(q=>ShapeSketch.addPt(s,q[0],q[1]).id);Q.forEach((id,i)=>ShapeSketch.addSide(s,id,Q[(i+1)%Q.length]));shapeSketchSave(s);});
  const L=order('double',()=>{setShapeType('custom');sDraft.polygon=[[0,0],[40,0],[40,20],[20,20],[20,40],[0,40]].map(([x,y],i)=>({x:String(x),y:String(y),id:'PV'+(i+1)}));sDraft=normalizeShapeDef(sDraft);inset(ShapeModule.compute(sDraft).edges.map(e=>e.id));});
  const R=order('double',()=>{sDraft.features=[{id:'r1',type:'radius',vertexId:shapeDraftGeometry().vertices[0].id,radius:'4'}];sDraft=normalizeShapeDef(sDraft);inset(ShapeModule.compute(sDraft).edges.map(e=>e.id));});
  const look=x=>x.plan.valid?x.plan.lites.map(z=>[concave(z.cuttingPoints),holds(z),+z.finishedW.toFixed(3),+z.cutW.toFixed(3)]):x.plan.reason;
  const screen=ShapeModule.dxfProductionResult(V.def).cutting.points;
  oqThrough(V.o.id,'verified');const b=glassBatchAssign(glassBatchRows([salesRecord(V.o.id)]),{}),g=cutPlanRun(b.number).plan.groups[0],mv=cutTrialSheet(b.number,g.glass,g.sheets[0].no,'maver'),ds=cutTrialSheet(b.number,g.glass,g.sheets[0].no,'disai');
  return {V:look(V),same:JSON.stringify(r3(V.plan.lites[0].cuttingPoints))===JSON.stringify(r3(screen)),finished:V.plan.lites[0].finishedPoints.length,L:look(L),R:look(R),
   batch:[mv,ds].map(x=>x.error||x.sheet.pieces.map(q=>q.contour?concave(q.contour):0)),files:[cutTrialMaver(mv),cutTrialDisai(ds)].map(f=>f.error||/508\.000 660\.400/.test(f.data))};
 }),{V:[[0,true,40,40]],same:true,finished:5,L:[[0,true,40,40],[0,true,39,39]],R:[[0,true,40,40],[0,true,39,39]],batch:[[0],[0]],files:[false,false]});

 const id=await p.evaluate(async()=>{
  oqReset();DB.shapeDef=[];DB.muntinBar.push(normalizeMuntinBar({id:'MB-QA',name:'Copper 3/4″',faceWidthIn:0.75,depthIn:0.25,exteriorColor:'Copper'}));
  DB.fritProduct.find(x=>x.id==='FRIT-CERAMIC').colors=['White','Acid Etched','Black'];normalizeMasterData();touch();
  const id=oqOrder(oqCustomer());salesDraftDrop();salesOrderEdit(id);const m=soDraft.makeups[0],l=soDraft.lines[0];
  Object.assign(m.panes[0],{visionType:'frit',frit:Object.assign({},m.panes[0].frit,{productId:'FRIT-CERAMIC',color:'Black',surface:2})});
  salesShapeByRef(l.shapeRef).muntin=shapeNormalizeMuntin({enabled:true,productId:'MB-QA',verticalBars:2,horizontalBars:1});
  if(!salesOrderSave())throw new Error(salesOrderErrorBox().textContent);salesDraftDrop();
  DB.fritProduct.find(x=>x.id==='FRIT-CERAMIC').colors=['White'];touch();await storageFlush();return id;
 });
 await p.reload();await p.waitForFunction(()=>typeof DB!=='undefined'&&DB.salesOrder&&DB.salesOrder.length>0);await fixture();
 eq('после F5 и Update свой профиль Muntin и убранный из карточки цвет фрита — те же, в заказе, ламинате и на чертеже; цвет бара на чертеже словом, даже если в имени его нет; удалённый профиль назван удалённым; старое «Full coverage» — по умолчанию',await p.evaluate(id=>{
  window.confirm=()=>true;const bar=()=>salesSheetMuntinInfo(salesShapeByRef(salesRecord(id).lines[0].shapeRef)).text;
  const look=()=>{const o=salesRecord(id);return [salesShapeByRef(o.lines[0].shapeRef).muntin.productId,o.makeups[0].panes[0].frit.color];};
  const f5=look();salesOrderEdit(id);soDraft.notes='QA';if(!salesOrderSave())return salesOrderErrorBox().textContent;salesDraftDrop();
  const out={f5,saved:look(),drawn:/Copper 3\/4/.test(bar()),lam:normalizeSalesLaminatedFrit({enabled:true,color:'Black'}).color,old:normalizeFritSpec({color:'Black',pattern:'Full coverage',coverage:'100'},{color:'White',pattern:FRIT_PATTERNS[0]},[1,2]).color};
  const keep=DB.muntinBar,own=keep.find(b=>b.id==='MB-QA');own.name='Slim 3/4';muntinBarsSync();out.colour=bar();own.name='Copper 3/4″';DB.muntinBar=keep.filter(b=>b.id!=='MB-QA');muntinBarsSync();out.removed=bar();DB.muntinBar=keep;muntinBarsSync();
  return out;
 },id),{f5:['MB-QA','Black'],saved:['MB-QA','Black'],drawn:true,lam:'Black',old:'White',colour:'Muntin bar: Slim 3/4 · 3/4″ × 1/4″ · Copper',removed:'Muntin bar: Removed profile — check colour and size'});

 eq('Count by сменили в Works: заметка и Save сумму не меняют, новая строка — по новому, Update prices — всё по новому; запись без способа держит тот, что виден по количеству',await p.evaluate(()=>{
  window.confirm=()=>true;oqReset();DB.shapeDef=[];const w=DB.serviceRate.find(r=>r.id==='muntinSection'),by=v=>{w.countBy=v;Object.assign(w,normalizeServiceRate(w));if(v==='sections')delete w.countBy;touch();};
  const bars=l=>{salesShapeByRef(l.shapeRef).muntin=shapeNormalizeMuntin({enabled:true,productId:'mb058_black',verticalBars:2,horizontalBars:1});};
  const q=(l,o)=>{const r=salesLineChargeRows(l,o).find(x=>x.key==='MUNTIN:section');return r&&[r.label,+r.basis.toFixed(2)];},save=()=>{if(!salesOrderSave())throw new Error(salesOrderErrorBox().textContent);};
  const make=()=>{const id=oqOrder(oqCustomer());salesDraftDrop();salesOrderEdit(id);soDraft.lines=soDraft.lines.slice(0,1);bars(soDraft.lines[0]);save();salesDraftDrop();return id;},total=id=>salesOrderCommercialTotals(salesRecord(id)).grand;
  by('sections');const id=make(),t0=total(id);by('unit');
  salesOrderEdit(id);soDraft.notes='Call before delivery';save();const note=total(id)===t0,kept=q(salesRecord(id).lines[0],salesRecord(id));
  const l=normalizeSalesOrderLine({makeupId:soDraft.makeups[0].id,width16:480,height16:640,qty:1,mark:'New'});soDraft.lines.push(l);salesEnsureLineShape(l);bars(l);const fresh=q(l,soDraft);soDraft.lines.pop();
  salesUpdatePrices();const upd=q(soDraft.lines[0],soDraft);save();const after=q(salesRecord(id).lines[0],salesRecord(id));salesDraftDrop();
  by('length');const old=make(),t1=total(old),rec=salesRecord(old).lines[0];delete rec.chargePricing['MUNTIN:section'].by;rec.measure.sig=salesMeasureSig(rec,salesRecord(old));by('sections');
  salesOrderEdit(old);soDraft.notes='Note';save();salesDraftDrop();const legacy=[q(salesRecord(old).lines[0],salesRecord(old))[0],total(old)===t1];
  /* Количества посчитаны прежним правилом (здесь — подменены): Save без правки строки их держит, правка строки и Update prices — считают заново. */
  const guard=window.GF_SCOPE_CHECK;window.GF_SCOPE_CHECK=false;const was=salesRecord(id).lines[0].measure.areas,old2=JSON.stringify(Object.assign({},was,{rounded:99,billable:99}));salesRecord(id).lines[0].measure.areas=JSON.parse(old2);const area=()=>salesRecord(id).lines[0].measure.areas.billable;
  const edit=fn=>{salesOrderEdit(id);fn();save();salesDraftDrop();return area();};
  const rule=[edit(()=>{soDraft.notes='Again';}),edit(()=>{soDraft.lines[0].qty=3;}),edit(()=>salesUpdatePrices())===was.billable];window.GF_SCOPE_CHECK=guard;
  return {note,kept,fresh,upd,after,legacy,rule};
 }),{note:true,kept:['Muntin sections',6],fresh:['Muntin',1],upd:['Muntin',1],after:['Muntin',1],legacy:['Muntin bar length',true],rule:[99,99,true]});

 eq('профиль Muntin, записанный другим компьютером, виден чертежу и выбору без F5',await p.evaluate(()=>{
  const row=Object.assign({},DB.muntinBar.find(b=>b.id==='mb100_black'),{name:'Black 7/8″',faceWidthIn:0.875,active:false}),s=storageBase.get('muntinBar').get('mb100_black').s;
  storageApplyRecords([{tbl:'muntinBar',id:'mb100_black',seq:s,data:JSON.stringify(row)}]);const m=MUNTIN_BARS.find(x=>x.id==='mb100_black');
  return [m.label,m.faceWidthIn,m.enabled];
 }),['Black 7/8″',0.875,false]);
 await t.c.close();
};
