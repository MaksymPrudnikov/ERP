/* Сохранённый заказ держит записанное, батч режет как на экране (аудит 13.12.2026, три проверяющих).
   - Рез: у 2D sketch с внутренним углом и у стекла с отступом батч и файлы Maver / Disai шли по самой фигуре, внутрь
     стекла, а Cutting Shape показывал прямую. Теперь везде внешняя оболочка. Стекло с отступом у скруглённой фигуры
     строится (раньше «inset is larger than the glass» или чужой контур).
   - Свой профиль Muntin после F5 становился Black 5/8″, убранный из карточки цвет фрита — White. Теперь в фигуре —
     снимок профиля: правка и удаление в Data чертёж заказа не меняют.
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
  /* Профиль без имени цвета, фигура без снимка (записана до 14.12.2026) и профиля больше нет. */
  const keep=DB.muntinBar,m=salesShapeByRef(salesRecord(id).lines[0].shapeRef).muntin;delete m.bar;
  DB.muntinBar=keep.map(b=>b.id==='MB-QA'?Object.assign({},b,{name:'Slim 3/4'}):b);muntinBarsSync();out.colour=bar();
  DB.muntinBar=keep.filter(b=>!['MB-QA','mb100_black'].includes(b.id));muntinBarsSync();out.removed=bar();m.productId='mb100_black';out.factory=bar();m.productId='MB-QA';DB.muntinBar=keep;muntinBarsSync();
  return out;
 },id),{f5:['MB-QA','Black'],saved:['MB-QA','Black'],drawn:true,lam:'Black',old:'White',colour:'Muntin bar: Slim 3/4 · 3/4″ × 1/4″ · Copper',removed:'Muntin bar: Removed profile — check colour and size',factory:'Muntin bar: Black 1″ × 1/4″'});

 eq('заказ в работе держит снимок профиля Muntin: в Data профиль переименовали, перекрасили, расширили и удалили — чертёж прежний; у фигуры без снимка он дописывается перед правкой; отпечатки фигуры и количеств те же',await p.evaluate(()=>{
  window.confirm=()=>true;oqReset();DB.shapeDef=[];['MB-S1','MB-S2'].forEach(k=>DB.muntinBar.push(normalizeMuntinBar({id:k,name:'Bronze 3/4',faceWidthIn:0.75,depthIn:0.25,exteriorColor:'Bronze',exteriorHex:'#8c5a2b',interiorHex:'#8c5a2b'})));normalizeMasterData();touch();
  const make=(pid,old)=>{const id=oqOrder(oqCustomer());salesDraftDrop();salesOrderEdit(id);soDraft.lines=soDraft.lines.slice(0,1);salesOrderConfigureShape(0);setShapeMuntinEnabled(true);setShapeMuntinSetup('productId',pid);saveShape();
   if(old)delete salesShapeByRef(soDraft.lines[0].shapeRef).muntin.bar;if(!salesOrderSave())throw new Error(salesOrderErrorBox().textContent);salesDraftDrop();return id;};
  const ids=[make('MB-S1'),make('MB-S2',true)],look=id=>{const o=salesRecord(id),s=salesShapeByRef(o.lines[0].shapeRef);return [salesSheetMuntinInfo(s).text,shapeMuntinGeoFor(s).geo.face,shapeFingerprint(s),salesMeasureSig(o.lines[0],o)];};
  const snap=ids.map(id=>!!salesShapeByRef(salesRecord(id).lines[0].shapeRef).muntin.bar),before=JSON.stringify(ids.map(look)),text=look(ids[0])[0];
  tab='masterdata';mdTab='works';mdCatKind='muntinBar';const edit=id=>{mdCatEditRow(id);[['md_catName','Gold 1'],['md_mbFace','1'],['md_mbExterior','Gold'],['md_mbInterior','Gold']].forEach(([k,v])=>{document.getElementById(k).value=v;});mdCatSave();};
  edit('MB-S1');edit('MB-S2');const edited=JSON.stringify(ids.map(look))===before,now=muntinProduct('MB-S2').label;
  mdCatDelete('MB-S1');mdCatDelete('MB-S2');const deleted=JSON.stringify(ids.map(look))===before;
  return {snap,text,edited,now,gone:!DB.muntinBar.some(b=>/^MB-S/.test(b.id)),deleted};
 }),{snap:[true,false],text:'Muntin bar: Bronze 3/4 · 3/4″ × 1/4″',edited:true,now:'Gold 1',gone:true,deleted:true});

 eq('заказ в архиве заперт: в Data удвоили цены, сменили Count by, кнопкой × удалили Muntin со своей ценой, распорку, газ, герметик и IGU parts, переименовали стекло — сумма, счёт, Work order и чертёж те же; в списках и выборе удалённого нет; копия — с новыми названиями',await p.evaluate(async()=>{
  window.confirm=()=>true;oqReset();DB.shapeDef=[];DB.removedMaterial=[];const keep=JSON.parse(JSON.stringify({glassProduct:DB.glassProduct,spacerVariant:DB.spacerVariant,gasProduct:DB.gasProduct,sealantProduct:DB.sealantProduct,iguPart:DB.iguPart,serviceRate:DB.serviceRate,muntinBar:DB.muntinBar}));
  DB.muntinBar.push(normalizeMuntinBar({id:'MB-AR',name:'Bronze 3/4',faceWidthIn:0.75,depthIn:0.25,exteriorColor:'Bronze',salePrice:6}));normalizeMasterData();touch();
  const id=oqOrder(oqCustomer());salesDraftDrop();salesOrderEdit(id);soDraft.makeups[0].panes.concat(soDraft.makeups[0].cavities).forEach(x=>{x.priceOverride=null;});salesShapeByRef(soDraft.lines[0].shapeRef).muntin=shapeNormalizeMuntin({enabled:true,productId:'MB-AR',verticalBars:2,horizontalBars:1});if(!salesOrderSave())throw new Error(salesOrderErrorBox().textContent);salesDraftDrop();
  const c=salesRecord(id).makeups[0].cavities[0],text=h=>{const d=document.createElement('div');d.innerHTML=h;return d.textContent;};
  const look=()=>{const o=salesRecord(id);return [salesOrderCommercialTotals(o).grand,JSON.stringify(docBuildModel('invoice',o)),JSON.stringify(docBuildModel('workOrder',o)),text(salesLineDrawing(o.lines[0],undefined,undefined,o).html)];};
  storageCommand(()=>{const x=salesRecord(id);x.status='done';x.statusDates=Object.assign({},x.statusDates,{done:'2026-01-10T12:00:00.000Z'});});const o=salesRecord(id),t=finOrderTotals(o).grand;finPersist(()=>finSaveReceiptRecord({customerId:o.customerId,date:'2026-01-15',method:'cash',reference:'',note:'',amount:t,allocations:[{orderId:id,amount:t}],currency:'CAD'},'','',true));
  const before=look();await storageFlush();archiveRun('2026-06-01',{});await storageFlush();const gone=!salesRecord(id);
  ['glassProduct','spacerVariant','gasProduct','sealantProduct','iguPart'].forEach(k=>DB[k].forEach(x=>['salePrice','salePriceAnnealed','salePriceTempered'].forEach(f=>{if(x[f]!=null)x[f]=x[f]*2+1;})));
  DB.serviceRate.find(r=>r.id==='muntinSection').countBy='unit';DB.glassProduct.forEach(g=>{g.name='New '+g.name;g.shortName='N'+g.code;});
  tab='masterdata';mdTab='works';mdSpacerDelete(c.spacerVariantId);const del=(k,i)=>{mdCatKind=k;mdCatDelete(i);};del('gasProduct',c.gasProductId);del('sealantProduct',c.secondarySealantId);del('muntinBar','MB-AR');DB.iguPart.slice().forEach(x=>del('iguPart',x.id));normalizeMasterData();touch();await storageFlush();
  const hidden=[salesActiveSpacerVariants().some(x=>x.id===c.spacerVariantId),activeSimple('gasProduct').some(x=>x.id===c.gasProductId),DB.iguPart.length];
  /* Сверка с живым расчётом здесь лишняя: цены и способ в Data уже другие, заказ держит записанное. */
  const guard=window.GF_SCOPE_CHECK;window.GF_SCOPE_CHECK=false;await archiveOpen(id);const after=look(),same=after.map((x,i)=>x===before[i]),copy=docBuildModel('workOrder',salesCopyOrderDraft(salesRecord(id)));salesDraftDrop();archiveVisitEnd();window.GF_SCOPE_CHECK=guard;
  const out={gone,total:before[0]>0,same,hidden,copy:/N6CLEAR/.test(JSON.stringify(copy))&&!/N6CLEAR/.test(after[2])};
  Object.keys(keep).forEach(k=>{DB[k]=keep[k];});DB.removedMaterial=[];normalizeMasterData();touch();return out;
 }),{gone:true,total:true,same:[true,true,true,true],hidden:[false,false,0],copy:true});

 /* Ревью 14.12.2026: экран архивного заказа показывал новое имя стекла, а счёт и Work order — прежнее. */
 const names=await p.evaluate(async()=>{
  window.confirm=()=>true;
  oqReset();
  DB.shapeDef=[];
  DB.removedMaterial=[];
  const TABLES=['glassProduct','spacerVariant','gasProduct'],keep=JSON.parse(JSON.stringify(Object.fromEntries(TABLES.map(k=>[k,DB[k]]))));
  const make=()=>{const id=oqOrder(oqCustomer());salesDraftDrop();return id;};
  const old=make(),live=make();
  storageCommand(()=>{const x=salesRecord(old);x.status='done';x.statusDates=Object.assign({},x.statusDates,{done:'2026-01-10T12:00:00.000Z'});});
  const o=salesRecord(old),total=finOrderTotals(o).grand;
  const pay={customerId:o.customerId,date:'2026-01-15',method:'cash',reference:'',note:'',amount:total,allocations:[{orderId:old,amount:total}],currency:'CAD'};
  finPersist(()=>finSaveReceiptRecord(pay,'','',true));
  await storageFlush();
  archiveRun('2026-06-01',{});
  await storageFlush();
  DB.glassProduct.forEach(g=>{g.name='ZZ '+g.name;g.shortName='ZZ'+g.code;});
  DB.gasProduct.forEach(g=>{g.name='ZZ '+g.name;});
  DB.spacerVariant.forEach(x=>{x.name='ZZ '+x.name;x.system='ZZ '+x.system;});
  touch();
  /* Видимое: текст экрана без списков и выбранное в каждом списке. */
  const seen=()=>{
   soExpandAll=true;
   tab='sales';
   render();
   const copy=document.querySelector('#app').cloneNode(true),picked=[...document.querySelectorAll('#app select')].map(x=>x.selectedOptions[0]?x.selectedOptions[0].textContent:'');
   copy.querySelectorAll('select').forEach(x=>x.remove());
   return copy.textContent+' '+picked.join(' ');
  };
  const guard=window.GF_SCOPE_CHECK;
  window.GF_SCOPE_CHECK=false;
  await archiveOpen(old);
  /* Все листы заказа (аудит 15.12.2026, пункт 5): пять документов из DOC_TITLES и чертёж каждой строки. */
  const screen=seen(),paper=Object.keys(DOC_TITLES).map(k=>JSON.stringify(docBuildModel(k,soDraft))).join(''),out={};
  const drawings=(soDraft.lines||[]).map(l=>(salesLineDrawing(l,null,null,soDraft)||{}).html||'').join('');
  out.screen=[/ZZ/.test(screen),/6CLEAR/.test(screen),/Argon/.test(screen),/Black Warm Edge/.test(screen)];
  out.paper=/ZZ/.test(paper);
  out.kinds=Object.keys(DOC_TITLES).join(',');
  out.drawings=[/ZZ/.test(drawings),/6CLEAR/.test(drawings),drawings.length>0];
  out.total=finOrderTotals(salesRecord(old)).grand===total;
  const copied=salesCopyOrderDraft(salesRecord(old));
  out.copy='pinned' in copied;
  salesDraftDrop();
  archiveVisitEnd();
  salesOrderEdit(live);
  const now=seen();
  out.live=[/ZZ6CLEAR/.test(now),/ZZ Argon/.test(now),/ZZ Black Warm Edge/.test(now)];
  soExpandAll=false;
  salesDraftDrop();
  window.GF_SCOPE_CHECK=guard;
  TABLES.forEach(k=>{DB[k]=keep[k];});
  normalizeMasterData();
  touch();
  return out;
 });
 eq('архив: стекло, газ и распорку переименовали — на экране заказа прежние имена, новых нет',names.screen,[false,true,true,true]);
 eq('архив: все документы заказа — Work order, Proforma, Confirmation, Invoice, Quote — с теми же прежними именами',[names.kinds,names.paper],['workOrder,proforma,confirmation,invoice,quote',false]);
 eq('архив: чертежи строк — с прежними именами, новых нет',names.drawings,[false,true,true]);
 eq('архив: сумма после переименования та же',names.total,true);
 eq('архив: копия заказа — без имён на день архива',names.copy,false);
 eq('заказ в работе после переименования показывает новые имена',names.live,[true,true,true]);

 eq('выключенный газ и удалённая распорка старого заказа стоят в выборе собой, а не первыми из списка; новому заказу удалённое цены не даёт',await p.evaluate(()=>{
  window.confirm=()=>true;const keep=JSON.parse(JSON.stringify({spacerVariant:DB.spacerVariant,gasProduct:DB.gasProduct}));oqReset();const id=oqOrder(oqCustomer());salesDraftDrop();salesOrderEdit(id);soExpandAll=true;
  const c=soDraft.makeups[0].cavities[0];DB.gasProduct.find(x=>x.id===c.gasProductId).active=false;const sys=mdById('spacerVariant',c.spacerVariantId).system;DB.spacerVariant.filter(x=>x.system===sys).slice().forEach(x=>mdRemoveRow('spacerVariant',x.id));touch();tab='sales';render();
  const sel=[...document.querySelectorAll('.mu-cavity select')].slice(0,3).map(s=>s.value),size=mdById('spacerVariant',c.spacerVariantId).size;const out={sel:[sel[0]===c.spacerVariantId,sel[1]===size,sel[2]===c.gasProductId],price:mdById('spacerVariant',c.spacerVariantId).salePrice};
  soExpandAll=false;salesDraftDrop();Object.keys(keep).forEach(k=>{DB[k]=keep[k];});DB.removedMaterial=[];normalizeMasterData();touch();return out;
 }),{sel:[true,true,true],price:null});

 eq('Count by сменили в Works: заметка и Save сумму не меняют, новая строка — по новому, Update prices — всё по новому',await p.evaluate(()=>{
  window.confirm=()=>true;oqReset();DB.shapeDef=[];const w=DB.serviceRate.find(r=>r.id==='muntinSection'),by=v=>{w.countBy=v;Object.assign(w,normalizeServiceRate(w));if(v==='sections')delete w.countBy;touch();};
  const bars=l=>{salesShapeByRef(l.shapeRef).muntin=shapeNormalizeMuntin({enabled:true,productId:'mb058_black',verticalBars:2,horizontalBars:1});};
  const q=(l,o)=>{const r=salesLineChargeRows(l,o).find(x=>x.key==='MUNTIN:section');return r&&[r.label,+r.basis.toFixed(2)];},save=()=>{if(!salesOrderSave())throw new Error(salesOrderErrorBox().textContent);};
  const make=()=>{const id=oqOrder(oqCustomer());salesDraftDrop();salesOrderEdit(id);soDraft.lines=soDraft.lines.slice(0,1);bars(soDraft.lines[0]);save();salesDraftDrop();return id;},total=id=>salesOrderCommercialTotals(salesRecord(id)).grand;
  by('sections');const id=make(),t0=total(id);by('unit');
  salesOrderEdit(id);soDraft.notes='Call before delivery';save();const note=total(id)===t0,kept=q(salesRecord(id).lines[0],salesRecord(id));
  const l=normalizeSalesOrderLine({makeupId:soDraft.makeups[0].id,width16:480,height16:640,qty:1,mark:'New'});soDraft.lines.push(l);salesEnsureLineShape(l);bars(l);const fresh=q(l,soDraft);soDraft.lines.pop();
  salesUpdatePrices();const upd=q(soDraft.lines[0],soDraft);save();const after=q(salesRecord(id).lines[0],salesRecord(id));salesDraftDrop();
  /* Количества посчитаны прежним правилом (здесь — подменены): Save без правки строки их держит, правка строки и Update prices — считают заново. */
  const guard=window.GF_SCOPE_CHECK;window.GF_SCOPE_CHECK=false;const was=salesRecord(id).lines[0].measure.areas,old2=JSON.stringify(Object.assign({},was,{rounded:99,billable:99}));salesRecord(id).lines[0].measure.areas=JSON.parse(old2);const area=()=>salesRecord(id).lines[0].measure.areas.billable;
  const edit=fn=>{salesOrderEdit(id);fn();save();salesDraftDrop();return area();};
  const rule=[edit(()=>{soDraft.notes='Again';}),edit(()=>{soDraft.lines[0].qty=3;}),edit(()=>salesUpdatePrices())===was.billable];window.GF_SCOPE_CHECK=guard;
  return {note,kept,fresh,upd,after,rule};
 }),{note:true,kept:['Muntin sections',6],fresh:['Muntin',1],upd:['Muntin',1],after:['Muntin',1],rule:[99,99,true]});

 /* Ревью 14.12.2026: способ счёта узнавали по подписи строки — новая подпись сдвинула бы сумму сохранённого заказа. */
 const ways=await p.evaluate(()=>{
  window.confirm=()=>true;
  const guard=window.GF_SCOPE_CHECK;
  window.GF_SCOPE_CHECK=false;
  oqReset();
  DB.shapeDef=[];
  const work=DB.serviceRate.find(r=>r.id==='muntinSection'),labels=Object.assign({},SALES_MUNTIN_LABEL),WAYS=['sections','length','bars','unit'];
  const countBy=v=>{work.countBy=v;work.unit=v==='length'?'ft':'pc';touch();};
  const line=id=>salesRecord(id).lines[0];
  const order=by=>{
   countBy(by);
   const id=oqOrder(oqCustomer());
   salesDraftDrop();
   salesOrderEdit(id);
   soDraft.lines=soDraft.lines.slice(0,1);
   salesShapeByRef(soDraft.lines[0].shapeRef).muntin=shapeNormalizeMuntin({enabled:true,productId:'mb058_black',verticalBars:3,horizontalBars:1});
   if(!salesOrderSave())throw new Error(salesOrderErrorBox().textContent);
   salesDraftDrop();
   return id;
  };
  const ids=WAYS.map(order),by=id=>line(id).chargePricing['MUNTIN:section'].by;
  const sums=()=>{touch();return JSON.stringify(ids.map(id=>salesOrderCommercialTotals(salesRecord(id)).grand));};
  const before=sums(),out={by:ids.map(by)};
  /* Записанные количества не подошли (сменились правила расчёта) — строка считается заново. */
  ids.forEach(id=>{line(id).measure.sig='0'.repeat(16);});
  out.recount=sums()===before;
  Object.keys(labels).forEach(k=>{SALES_MUNTIN_LABEL[k]='Renamed '+k;});
  out.renamed=sums()===before;
  Object.assign(SALES_MUNTIN_LABEL,labels);
  out.countBy=WAYS.map(v=>{countBy(v);return sums()===before;});
  out.fresh=by(order('bars'));
  countBy('sections');
  delete work.countBy;
  touch();
  window.GF_SCOPE_CHECK=guard;
  return out;
 });
 eq('Muntin: способ счёта записан в строке заказа кодом',ways.by,['sections','length','bars','unit']);
 eq('Muntin: сохранённый заказ, посчитанный заново, держит свой способ и сумму',ways.recount,true);
 eq('Muntin: подписи строк переименовали — суммы сохранённых заказов те же',ways.renamed,true);
 /* Аудит 15.12.2026, пункт 8: короткий код на кнопке Services — по виду работы из ключа строки, а не по подписи. */
 eq('коды Services — по ключу строки: подпись переименовали или к ней дописали толщину — код тот же',await p.evaluate(()=>{
  const keys=['EDGE:flatPolish:6','EDGE:roughArris:6','EDGE:cncShapePolish:6','EDGE:lamiPolish:flatx2','EDGE:cncLamiPolish:flatx2',
   'EDGE:miter:6','FEATURE:radius:6','FEATURE:cutout:6','FEATURE:notch-hand:6','FEATURE:notch-cnc:6','MUNTIN:section','MUNTIN:misfit',
   'SURCHARGE:shape-unit','MI:hole:0.5-1'];
  return keys.map(k=>salesChargeShortLabel({key:k,label:'Renamed work · 6 mm'})).join(' ');
 }),'POLI ARRIS CNC POL LAMPOL CNC LAMI MITER RAD CUT NOTCH NOTCH MUNTIN MUNTIN SHAPE HOLE');
 eq('Muntin: Count by в Works сменили — суммы сохранённых заказов те же',ways.countBy,[true,true,true,true]);
 eq('Muntin: новый заказ берёт способ из Works',ways.fresh,'bars');

 eq('профиль Muntin, записанный другим компьютером, виден чертежу и выбору без F5',await p.evaluate(()=>{
  const row=Object.assign({},DB.muntinBar.find(b=>b.id==='mb100_black'),{name:'Black 7/8″',faceWidthIn:0.875,active:false}),s=storageBase.get('muntinBar').get('mb100_black').s;
  storageApplyRecords([{tbl:'muntinBar',id:'mb100_black',seq:s,data:JSON.stringify(row)}]);const m=MUNTIN_BARS.find(x=>x.id==='mb100_black');
  return [m.label,m.faceWidthIn,m.enabled];
 }),['Black 7/8″',0.875,false]);
 eq('Muntin: форма берёт ставку строки заказа (прайс клиента, записанная), футы — футами, выключенный профиль в списке собой, в Work order — ширина и цвет',await p.evaluate(()=>{
  window.confirm=()=>true;oqReset();DB.shapeDef=[];const w=DB.serviceRate.find(r=>r.id==='muntinSection'),bar=DB.muntinBar.find(b=>b.id==='mb058_black'),out={};bar.salePrice=6;w.countBy='length';w.unit='ft';muntinBarsSync();touch();
  const c=oqCustomer();DB.priceList.push({id:'PL-MB',kind:'customer',customerId:c.id,name:'',rows:[{id:'R1',target:'service:muntinSection',price:3,bands:{},at:'2026-12-14'}]});touch();
  const id=oqOrder(c);salesDraftDrop();salesOrderEdit(id);soDraft.lines=soDraft.lines.slice(1);const l=soDraft.lines[0];salesShapeByRef(l.shapeRef).muntin=shapeNormalizeMuntin({enabled:true,productId:'mb058_black',verticalBars:2,horizontalBars:1});touch();
  const r=salesLineChargeRows(l).find(x=>x.key==='MUNTIN:section');out.row=[r.basis,salesChargeUnitValue(r.basis,r.unit),salesRateText(3,r.unit,'CAD'),docBasis(r.basis,r.unit)];
  salesOrderConfigureShape(0);out.form=shapeMuntinPriceText(sDraft.muntin).hint;salesBridgeCancel('shape');if(!salesOrderSave())throw new Error(salesOrderErrorBox().textContent);
  /* Прайса клиента больше нет, заказ держит записанную ставку: сверка с живым расчётом лишняя. */const guard=window.GF_SCOPE_CHECK;window.GF_SCOPE_CHECK=false;bar.active=false;muntinBarsSync();DB.priceList=DB.priceList.filter(x=>x.id!=='PL-MB');touch();salesOrderConfigureShape(0);sMuntinOpen=true;sWorkspaceTab='fabrication';out.saved=shapeMuntinPriceText(sDraft.muntin).hint;
  const d=document.createElement('div');d.innerHTML=shapeMuntinEditor();const pick=[...d.querySelectorAll('select')].find(s=>[...s.options].some(o=>o.value==='mb058_white'));out.pick=pick.value;salesBridgeCancel('shape');salesDraftDrop();
  const o=salesRecord(id),chips=()=>docBuildModel('workOrder',salesRecord(id)).items[0].lites.map(x=>x.chips.map(y=>y.text).filter(y=>/Muntin/.test(y)).join()).join('|');out.wo=chips();
  salesShapeByRef(o.lines[0].shapeRef).muntin=shapeNormalizeMuntin({enabled:true,productId:'mb058_black_white',verticalBars:1,horizontalBars:0});touch();out.two=/Muntin · 5\/8″ Black \/ White/.test(chips());
  bar.active=true;bar.salePrice=null;delete w.countBy;w.unit='pc';muntinBarsSync();touch();window.GF_SCOPE_CHECK=guard;return out;
 }),{row:[8.95,'8.95 ft','3.00 CAD/ft','8.95 ft'],form:'8.95 ft × 3.00 CAD',saved:'8.95 ft × 3.00 CAD',pick:'mb058_black',wo:'Muntin · 5/8″ Black|Muntin · 5/8″ Black',two:true});

 eq('Prairie не влезает после смены размера: Save спрашивает; при счёте по футам строка без ставки и Total неполный, а не молча без Muntin; по делениям — сумма та же',await p.evaluate(()=>{
  oqReset();DB.shapeDef=[];const w=DB.serviceRate.find(r=>r.id==='muntinSection'),asked=[],keep=window.confirm;window.confirm=t=>{asked.push(t);return true;};
  const run=by=>{if(by==='length'){w.countBy='length';w.unit='ft';}else{delete w.countBy;w.unit='pc';}touch();const id=oqOrder(oqCustomer());salesDraftDrop();salesOrderEdit(id);soDraft.lines=soDraft.lines.slice(1);const l=soDraft.lines[0],s=salesShapeByRef(l.shapeRef);s.muntin=shapeNormalizeMuntin({enabled:true,productId:'mb058_black',verticalBars:2,horizontalBars:2,fromEdge:'8'});
   const fits=salesOrderCommercialTotals(soDraft).complete,none=salesMuntinWarnings(soDraft).length;s.w='14';l.width16=224;asked.length=0;const rows=salesLineChargeRows(l).filter(x=>/^MUNTIN/.test(x.key)).map(x=>[x.key,x.catalogRate==null]),done=salesOrderCommercialTotals(soDraft).complete;salesOrderSave();salesDraftDrop();return [fits,none,rows,done,asked.some(t=>/Muntin warning[^]*Line 1: the muntin bars do not fit 14/.test(t))];};
  const out={length:run('length'),sections:run('sections')};window.confirm=keep;return out;
 }),{length:[true,0,[['MUNTIN:misfit',true]],false,true],sections:[true,0,[['MUNTIN:section',false]],true,true]});
 /* Владелец 14.12.2026 про L из Custom: «эта фигура по факту топ райт нотч» — стол режет прямоугольник, вырез делают потом. */
 eq('прямой вырез в углу — прямоугольником у любой фигуры: L в обе стороны обхода, лесенка, T, косая стенка, скругление внутри и R у выреза, под скатом; V, стрела и острый угол за стеклом — от выступа к выступу; стекло не теряется',await p.evaluate(()=>{
  const id=P=>P.map((_,i)=>'e'+i),cut=(P,ids)=>shapePrepareCuttingContour(P,P.map(()=>0),ids||id(P)).points,arc=(x,y,r,a0,a1)=>Array.from({length:9},(_,i)=>{const a=(a0+(a1-a0)*i/8)*Math.PI/180;return [x+r*Math.cos(a),y+r*Math.sin(a)];});
  const box=Q=>{const b=fabEdgeBounds(Q);return Q.length===4&&Math.abs(Math.abs(fabSignedArea(Q))-(b.maxX-b.minX)*(b.maxY-b.minY))<.01;},L=[[0,0],[37,0],[37,20],[17,20],[17,71],[0,71]],A=arc(17.5,20.5,.5,270,180),B=arc(15,69,2,0,90);
  const yes={L,back:L.slice().reverse(),from:L.slice(3).concat(L.slice(0,3)),stairs:[[0,0],[37,0],[37,20],[30,20],[30,60],[17,60],[17,71],[0,71]],T:[[15,0],[25,0],[25,30],[40,30],[40,40],[0,40],[0,30],[15,30]]};
  const no={V:[4,[[0,0],[30,10],[40,40],[20,26],[0,40]]],arrow:[3,[[0,0],[30,10],[0,20],[8,10]]],sharp:[5,[[0,0],[40,0],[40,20],[20,20],[20,60],[0,20]]]},rise=cut([[0,0],[40,0],[40,20],[30,20],[30,48],[0,40]]),slope=cut([[0,0],[37,0],[37,20],[17,20],[17,50],[0,58]]),skew=cut([[0,0],[37,0],[37,20],[25,30],[17,71],[0,71]]);
  const out={yes:Object.keys(yes).filter(k=>!box(cut(yes[k]))),no:Object.keys(no).filter(k=>cut(no[k][1]).length!==no[k][0]),slope:[slope.length,+Math.max(...slope.map(q=>q[1])).toFixed(2)],rise:[rise.length,+Math.max(...rise.map(q=>q[1])).toFixed(2)],skew:box(skew)};
  out.round=[box(cut([[0,0],[37,0],[37,20]].concat(A,[[17,71],[0,71]]),['b','r','t'].concat(A.map((_,i)=>i===8?'w':'R1'),['x','l']))),box(cut([[0,0],[37,0],[37,20],[17,20]].concat(B,[[0,71]]),['b','r','t','w'].concat(B.map((_,i)=>i===8?'top':'R2'),['l'])))];
  let s=11,lost=0,bent=0,n=0;const rnd=()=>(s=s*16807%2147483647)/2147483647;
  for(let k=0;k<1500;k++){const W=20+rnd()*60,H=20+rnd()*60,P=[];[[0,0,1,1],[W,0,-1,1],[W,H,-1,-1],[0,H,1,-1]].forEach(([x,y,a,b],i)=>{if(rnd()<.4){P.push([x,y]);return;}const w=2+rnd()*(W/2-3),h=2+rnd()*(H/2-3),q=[[x,y+b*h],[x+a*w,y+b*h],[x+a*w,y+(rnd()-.5)]];if(i%2)q.reverse();P.push(...q);});
   if(fabPolySelfIntersects(P))continue;n++;const Q=cut(P);if(P.some(q=>!fabPointInPoly(q,Q)&&fabPointPolyDistance(q,Q)>1e-6))lost++;if(Q.some((_,i)=>shapeConcaveVertex(Q,i,1)))bent++;}
  return Object.assign(out,{many:n>1000,lost,bent});
 }),{yes:[],no:[],slope:[4,58],rise:[4,50.67],skew:true,round:[true,true],many:true,lost:0,bent:0});
 /* Аудит 15.12.2026, пункт 1: номера дуги нет в types (номера точек и кромок разошлись) — правило по числу отрезков, как
    без types. Раньше такая дуга считалась прямой, и рез L со скруглением у выреза шёл косой линией вместо прямоугольника. */
 eq('рез: номера дуги нет в types — дуга по числу отрезков, как без types; названная прямой — прямая',await p.evaluate(()=>{
  const arc=(x,y,r,a0,a1)=>Array.from({length:9},(_,i)=>{const a=(a0+(a1-a0)*i/8)*Math.PI/180;return [x+r*Math.cos(a),y+r*Math.sin(a)];});
  const text=Q=>Q.map(q=>q.map(v=>+v.toFixed(3)).join(',')).join(' ');
  const B=arc(15,69,2,0,90),P=[[0,0],[37,0],[37,20],[17,20]].concat(B,[[0,71]]);
  const ids=['b','r','t','w'].concat(B.map((_,i)=>i===8?'top':'R'),['l']);
  const lines=Object.fromEntries(ids.filter(i=>i!=='R').map(i=>[i,'line']));
  const cut=types=>text(shapePrepareCuttingContour(P,P.map(()=>0),ids,types).points);
  const box='0,0 37,0 37,71 0,71';
  return {none:cut(),empty:cut({}),partial:cut(lines),arc:cut(Object.assign({R:'arc'},lines)),line:cut(Object.assign({R:'line'},lines))!==box};
 }),{none:'0,0 37,0 37,71 0,71',empty:'0,0 37,0 37,71 0,71',partial:'0,0 37,0 37,71 0,71',arc:'0,0 37,0 37,71 0,71',line:true});

 /* Ревью 14.12.2026: одна фигура — один рез, как её ни нарисовали. Лишние точки на прямой стороне и выемка дальше по ней
    оставляли L без прямоугольника: заготовка больше и бордер 1″. */
 const split=await p.evaluate(()=>{
  const out={},L=[[0,0],[37,0],[37,20],[17,20],[17,71],[0,71]],dots=[[0,0],[37,0],[37,10],[37,20],[17,20],[17,71],[8,71],[0,71]];
  const own=P=>P.map((_,i)=>'e'+i),lines=ids=>Object.fromEntries(ids.map(i=>[i,'line'])),text=P=>P.map(q=>q.map(v=>+v.toFixed(3)).join(',')).join(' ');
  const cut=(P,o)=>{o=o||{};const ids=o.ids||own(P);return shapePrepareCuttingContour(P,o.dist||P.map(()=>0),ids,o.types||lines(ids));};
  const order=(make,chord)=>{
   tab='configurators';
   openShapeNew('rectangle');
   sDraft.w='37';
   sDraft.h='71';
   sDraft.thickness='6';
   make();
   /* Rectangle: правило 14.12 — для сохранённых раньше фигур и по выбору; у новых — от вершины до вершины (18.12.2026). */
   if(!chord)delete sDraft.notchCut;
   const def=normalizeShapeDef(sDraft);
   cancelShapeEdit();
   const id=oqOrder(oqCustomer());
   salesDraftDrop();
   salesOrderEdit(id);
   const l=normalizeSalesOrderLine({makeupId:soDraft.makeups[0].id,width16:592,height16:1136,qty:1,mark:'L'});
   def.id='QS-'+id;
   def.ownerLineId=l.id;
   DB.shapeDef.push(normalizeShapeDef(def));
   l.shapeRef=normalizeShapeRef({id:def.id,revision:def.revision||0});
   soDraft.lines=[l];
   const z=salesEffectiveCuttingPlan(l,null,soDraft).lites[0],b=fabEdgeBounds(z.cuttingPoints);
   const res=[z.cuttingPoints.length,b.maxX-b.minX,b.maxY-b.minY,z.safetyBorder.value,salesLineAreas(l,soDraft).billable].join(' ');
   salesDraftDrop();
   return res;
  };
  const custom=(P,chord)=>order(()=>{setShapeType('custom');sDraft.polygon=P.map(([x,y],i)=>({x:String(x),y:String(y),id:'PV'+(i+1)}));},chord);
  const sketch=P=>order(()=>{
   const s=ShapeSketch.empty(),V=P.map(q=>ShapeSketch.addPt(s,q[0],q[1]).id);
   V.forEach((id,i)=>ShapeSketch.addSide(s,id,V[(i+1)%V.length]));
   shapeSketchSave(s);
  });
  out.clean=custom(L);
  out.custom=custom(dots);
  out.chord=custom(L,true);
  out.sketch=sketch(dots);
  out.door=text(cut([[0,0],[40,0],[40,30],[37,30],[37,40],[40,40],[40,70],[30,70],[30,80],[0,80]]).points);
  const two=[[0,0],[37,0],[37,20],[17,20],[17,69],[16.41,70.41],[15,71],[0,71]],ids=['b','r','n1','n2','R','R','t','l'];
  out.arc=text(cut(two,{ids,types:Object.assign(lines(ids),{R:'arc'})}).points);
  out.noise=cut([[0,0],[12,1e-5],[15,3],[18,1e-5],[37,0],[37,71],[0,71]],{dist:[.1,.5,.5,.1,.2,.2,.2]}).dist;
  out.dent=text(cut([[0,0],[37,0],[36.99999,10],[37,20],[30,60],[0,60]]).points);
  /* Случайные фигуры: точки на сторонах с шумом и без — площадь та же, угол стекла не теряется. */
  let s=3;
  const rnd=()=>(s=s*16807%2147483647)/2147483647;
  out.random=[0,1e-15,1e-12,1e-9,1e-5].map(noise=>{
   let bad=0;
   for(let k=0;k<400;k++){
    const W=20+rnd()*60,H=20+rnd()*60,w=3+rnd()*(W/2),h=3+rnd()*(H/2),turn=Math.floor(rnd()*4),P=[],j=()=>(rnd()-.5)*2*noise;
    const R=[[0,0],[W,0],[W,H-h],[W-w,H-h],[W-w,H],[0,H]].map(([x,y])=>turn===0?[x,y]:turn===1?[W-x,H-y]:turn===2?[H-y,x]:[y,W-x]);
    R.forEach((a,i)=>{const b=R[(i+1)%6],m=3+Math.floor(rnd()*3);for(let q=0;q<m;q++)P.push([a[0]+(b[0]-a[0])*q/m+j(),a[1]+(b[1]-a[1])*q/m+j()]);});
    const c=cut(P).points,lost=P.some(q=>!fabPointInPoly(q,c)&&fabPointPolyDistance(q,c)>1e-5);
    if(lost||Math.abs(Math.abs(fabSignedArea(c))-W*H)>.01)bad++;
   }
   return bad;
  });
  return out;
 });
 eq('рез: L из Custom с лишними точками на сторонах — как чистая: прямоугольник, без бордера, та же площадь к оплате',split.custom,split.clean);
 eq('рез: такая же L из 2D sketch — тоже',split.sketch,split.clean);
 /* 18.12.2026: у новой фигуры — от вершины до вершины; косая сторона реза получает бордер 1″, к оплате 38 × 71. */
 eq('рез: новая L в заказе — от вершины до вершины, бордер на косой; Rectangle — 37 × 71 без бордера',[split.chord,split.clean],['5 37 71 1 18.8','4 37 71 0 18.3']);
 eq('рез: вырез в углу и выемка на той же стороне — прямоугольник',split.door,'0,0 40,0 40,80 0,80');
 eq('рез: скругление из двух отрезков у выреза — дуга, а не сторона',split.arc,'0,0 37,0 37,71 0,71');
 eq('рез: шум координат на стороне с выемкой — припуск стороны, а не стенок выемки',split.noise,[.1,.2,.2,.2]);
 eq('рез: точка, вдавленная шумом, не выводит рез за стекло',split.dent,'0,0 37,0 37,20 30,60 0,60');
 eq('рез: случайные фигуры с точками на сторонах, с шумом координат и без, — полный прямоугольник, угол стекла не теряется',split.random,[0,0,0,0,0]);

 eq('L 37 × 71 с вырезом 20 × 51: Custom, 2D sketch и Smart (раньше «corner steps do not fit») — рез, место на листе, площадь и файл станка одинаковые: Rectangle — без бордера, от вершины до вершины (новая фигура) — 38 × 71; верхние вырезы внахлёст — отказ',await p.evaluate(()=>{
  window.confirm=()=>true;oqReset();DB.shapeDef=[];DB.glassSheet=[normalizeGlassSheet({productCode:'6CLEAR',supplier:'Vitro',sheetWIn:96,sheetHIn:130,availability:'stock'})];const Q=[[0,0],[37,0],[37,20],[17,20],[17,71],[0,71]];
  const smart=(e,f,c)=>{setShapeType('smart');sDraft.w='37';sDraft.h='71';render();setShapeCorner('tr','single');setShapeExtra('E',e);setShapeExtra('F',f);setShapeC(c);};
  const order=(make,chord)=>{
   tab='configurators';openShapeNew('rectangle');sDraft.w='37';sDraft.h='71';sDraft.thickness='6';make();if(!chord)delete sDraft.notchCut;sDraft=normalizeShapeDef(sDraft);const def=JSON.parse(JSON.stringify(sDraft));cancelShapeEdit();
   const id=oqOrder(oqCustomer());salesDraftDrop();salesOrderEdit(id);salesSelectMakeup(soDraft.makeups[0].id);salesSetUnitType('single');soDraft.makeups[0].panes.forEach(x=>{x.heatTreatmentId='HT-AN';});
   const l=normalizeSalesOrderLine({makeupId:soDraft.makeups[0].id,width16:592,height16:1136,qty:1,mark:'L'});def.id='QL-'+id;def.ownerLineId=l.id;DB.shapeDef.push(normalizeShapeDef(def));l.shapeRef=normalizeShapeRef({id:def.id,revision:def.revision||0});
   soDraft.lines=[l];salesLineChargeRows(l).forEach(r=>{salesEnsureChargePricing(l,r).orderRate=1;});if(!salesOrderSave())throw new Error(salesOrderErrorBox().textContent);salesDraftDrop();oqThrough(id,'verified');
   const o=salesRecord(id),plan=salesEffectiveCuttingPlan(o.lines[0],null,o),z=plan.lites[0],b=fabEdgeBounds(z.cuttingPoints),n=glassBatchAssign(glassBatchRows([o]),{}).number,g=cutPlanRun(n).plan.groups[0],mv=cutTrialSheet(n,g.glass,g.sheets[0].no,'maver');
   return [z.cuttingPoints.length,b.maxX-b.minX,b.maxY-b.minY,z.safetyBorder.value,z.footprint.width,z.footprint.height,salesLineAreas(o.lines[0],o).billable,!!cutTrialMaver(mv).data].join(' ');
  };
  const all=ch=>[order(()=>{setShapeType('custom');sDraft.polygon=Q.map(([x,y],i)=>({x:String(x),y:String(y),id:'PV'+(i+1)}));},ch),order(()=>{const s=ShapeSketch.empty(),V=Q.map(q=>ShapeSketch.addPt(s,q[0],q[1]).id);V.forEach((id,i)=>ShapeSketch.addSide(s,id,V[(i+1)%V.length]));shapeSketchSave(s);},ch),order(()=>smart('51','20','20'),ch)],[custom,sketch,sm]=all(false),C=all(true);
  tab='configurators';openShapeNew('rectangle');smart('20','30','51');setShapeCorner('tl','single');setShapeExtra('E','20');setShapeExtra('F','20');Object.keys(sDraft.smart.extraEdges).forEach(k=>setShapeExtra(k,'20'));const over=shapeDraftResult();cancelShapeEdit();
  return {custom,same:[sketch===custom,sm===custom],chord:[C[0],C[1]===C[0],C[2]===C[0]],over:[over.valid,(over.errors||[]).some(x=>/corner notches overlap by 3″/.test(x))]};
 }),{custom:'4 37 71 0 37 71 18.3 true',same:[true,true],chord:['5 37 71 1 38 71 18.8 true',true,true],over:[false,true]});

 eq('Cutting Shape: линия размера — по резу, а не по бордеру',await p.evaluate(()=>{
  cancelShapeEdit();tab='configurators';openShapeNew('custom');sDraft.polygon=[[0,0],[0,60],[20,60],[50,20],[50,0]].map((q,i)=>({id:'PV'+(i+1),x:String(q[0]),y:String(q[1])}));sDraft.w='50';sDraft.h='60';sDraft.thickness='10';
  const r=shapeDraftResult(),d=new DOMParser().parseFromString(shapeCuttingSvg(r),'image/svg+xml'),xs=[...d.querySelectorAll('path')].find(x=>x.getAttribute('stroke-width')==='2.2').getAttribute('d').match(/-?[\d.]+/g).map(Number).filter((_,i)=>i%2===0);
  const line=[...d.querySelectorAll('line')].map(l=>['x1','y1','x2','y2'].map(k=>+l.getAttribute(k))).filter(l=>Math.abs(l[1]-l[3])<.01).sort((a,b)=>b[1]-a[1])[0];cancelShapeEdit();
  return r.cutting.safetyBorder.value>0&&Math.abs(Math.abs(line[2]-line[0])-(Math.max(...xs)-Math.min(...xs)))<1;
 }),true);

 /* Владелец 14.12.2026: «домик не показывает размеры домика, не понятно, они эквивалентные или нет», «странное, нет стрелок». */
 eq('домик: место вершины — обе части (25 и 25, сдвинутый — 20 и 30), вершина сбоку — по высоте; длина ската — линией со стрелками от края до края у Custom, Raked, Triangle и DXF; с клемой — за её размером; число подвинули — линия на месте, скрыли — нет',await p.evaluate(()=>{
  const open=(type,pts)=>{cancelShapeEdit();tab='configurators';openShapeNew('rectangle');sDraft.w='50';sDraft.h='60';sDraft.thickness='10';setShapeType(type);if(pts)sDraft.polygon=pts.map((q,i)=>({id:'PV'+(i+1),x:String(q[0]),y:String(q[1])}));},doc=()=>new DOMParser().parseFromString(shapeSheetSvg(shapeDraftResult(),false),'image/svg+xml');
  const nums=d=>[...d.querySelectorAll('text')].map(x=>x.textContent.trim()),has=(d,list)=>{const N=nums(d);return list.every(v=>{const i=N.indexOf(v);if(i<0)return false;N.splice(i,1);return true;});},lines=d=>[...d.querySelectorAll('.shape-slant-dimension line[marker-start]')].map(l=>['x1','y1','x2','y2'].map(k=>+l.getAttribute(k)));
  const G=[[0,0],[0,40],[25,60],[50,40],[50,0]],O=[[0,0],[0,40],[20,60],[50,40],[50,0]],S=[[0,0],[0,60],[30,60],[50,35],[30,0]],out={};
  open('custom',G);let d=doc();out.even=[has(d,['25','25','32','32','40','40','50','60']),lines(d).length];open('custom',O);d=doc();out.off=has(d,['20','30','28 5/16','36 1/16']);open('custom',S);out.side=has(doc(),['25','35']);
  open('raked');const rk=lines(doc()).length;open('triangle');d=doc();out.other=[rk,lines(d).length,has(d,['24','26'])];
  open('custom',G);const far=l=>{const T=shapeDrawnPreviewTransform(shapeDraftResult()),a=shapeAt(T,[0,40]),b=shapeAt(T,[25,60]),L=Math.hypot(b[0]-a[0],b[1]-a[1]);return Math.round(Math.abs((l[0]-a[0])*(b[1]-a[1])-(l[1]-a[1])*(b[0]-a[0]))/L);},left=()=>far(lines(doc())[0]),free=left();
  sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'c',type:'clamp',edge:'top',distance:16})];out.mark=[free,left()];sDraft.manufacturingItems=[];
  sDraft.drawingLayout={'edge:E:PV2':{dx:30,dy:0}};out.moved=lines(doc()).length;sDraft.drawingLayout={'edge:E:PV2':{hide:true}};out.hidden=lines(doc()).length;cancelShapeEdit();return out;
 }),{even:[true,2],off:true,side:true,other:[1,2,true],mark:[18,68],moved:2,hidden:1});
 /* B1 плана 15.12.2026: «29 1/16 хочу выше» — линию размера косой стороны двигают поперёк стороны, число и выносные за ней. */
 eq('B1: линия размера косой стороны домика двигается поперёк себя, число и выносные едут с ней, в меню линии − / +',await p.evaluate(()=>{
  cancelShapeEdit();tab='configurators';openShapeNew('rectangle');sDraft.w='50';sDraft.h='60';sDraft.thickness='10';setShapeType('custom');
  sDraft.polygon=[[0,0],[0,40],[25,60],[50,40],[50,0]].map((q,i)=>({id:'PV'+(i+1),x:String(q[0]),y:String(q[1])}));
  const one=lay=>{sDraft.drawingLayout=lay;const d=new DOMParser().parseFromString(shapeSheetSvg(shapeDraftResult(),false),'image/svg+xml'),g=d.querySelector('[data-layout-key="edge:E:PV2|line"]'),t=d.querySelector('text[data-edge-id="E:PV2"]');
   return {tf:g?g.getAttribute('transform')||'':null,t:[+t.getAttribute('x'),+t.getAttribute('y')],f:[...d.querySelectorAll('.shape-slant-dimension .shape-dim-foot')].slice(0,2).map(l=>[+l.getAttribute('x2'),+l.getAttribute('y2')])};};
  const a=one({}),b=one({'edge:E:PV2|line':{dx:-20,dy:-20}}),m=/translate\((-?[\d.]+) (-?[\d.]+)\)/.exec(b.tf),sh=m?[+m[1],+m[2]]:[0,0],near=(p,q)=>Math.abs(p[0]-q[0]-sh[0])<.3&&Math.abs(p[1]-q[1]-sh[1])<.3;
  const menu=shapeLayoutMenuSvg('edge:E:PV2|line',100,100,960,{out:[.6,-.8],noScale:true});cancelShapeEdit();
  return {still:a.tf,across:!!m&&Math.abs(sh[0])>1&&Math.abs(sh[1])>1,num:near(b.t,a.t),feet:b.f.length===2&&near(b.f[0],a.f[0])&&near(b.f[1],a.f[1]),menu:/>−<\/text>/.test(menu)&&/>\+<\/text>/.test(menu)};
 }),{still:'',across:true,num:true,feet:true,menu:true});
 eq('наконечник у всех размеров чертежа один: сплошной и одного размера — на экране, на печати, в мм и у 2D sketch (у сторон была серая галочка, её не видно)',await p.evaluate(()=>{
  const open=()=>{cancelShapeEdit();tab='configurators';openShapeNew('rectangle');sDraft.w='33';sDraft.h='85';sDraft.thickness='10';},Q=[[0,0],[0,85],[27,85.125],[33,85.1875],[33,43.75],[27.25,43.5],[27,0]],bad=[];
  const look=(n,svg)=>{const d=new DOMParser().parseFromString(svg,'image/svg+xml'),M=[...d.querySelectorAll('marker')],used=new Set([...d.querySelectorAll('[marker-start]')].map(x=>x.getAttribute('marker-start').slice(5,-1)));
   if(!used.size)bad.push(n+' без стрелок');used.forEach(id=>{const m=M.find(x=>x.id===id),q=m&&m.querySelector('path');if(!m||m.getAttribute('markerWidth')!=='9'||m.getAttribute('markerUnits')!=='userSpaceOnUse'||!/Z$/.test(q.getAttribute('d'))||q.getAttribute('fill')==='none')bad.push(n+' '+id);});};
  const all=n=>{sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'h',type:'hole',x:8,y:30,diameter:'1/2'})];look(n+' печать',shapeSheetSvg(shapeDraftResult(),false));sWorkspaceTab='cutout';sView='production';[false,true].forEach(mm=>{sMetricDetail=mm;render();look(n+(mm?' мм':' экран'),document.querySelector('#shapeLivePreview svg').outerHTML);});sMetricDetail=false;};
  open();setShapeType('custom');sDraft.polygon=Q.map((q,i)=>({id:'PV'+(i+1),x:String(q[0]),y:String(q[1])}));all('custom');open();setShapeType('smart');all('smart');open();setShapeType('raked');all('raked');
  open();render();shapeSketchOpen();window.confirm=()=>true;const k=ShapeSketch.empty(),V=Q.slice().reverse().map(q=>ShapeSketch.addPt(k,q[0],q[1]).id);V.forEach((id,i)=>ShapeSketch.addSide(k,id,V[(i+1)%V.length]));shapeSketchSave(k);sWorkspaceTab='cutout';sView='production';render();look('sketch',document.querySelector('#shapeLivePreview svg').outerHTML);
  cancelShapeEdit();return bad;
 }),[]);
 await t.c.close();
};
