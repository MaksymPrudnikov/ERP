/* Узорное стекло (владелец, 22.12.2026): рисунок на листе в Data, колонка Direction в заказе, массовая правка, рисунок вдоль стороны
   фигуры, рёбра на чертеже, стикер и бумаги. */
module.exports=async function({page,eq}){
 console.log('pattern');const t=await page(undefined,{width:1500,height:950}),p=t.p;await require('./optimization-fixture')(p);
 const prep=()=>p.evaluate(()=>{
  window.said=[];window.alert=m=>said.push(String(m));window.confirm=()=>true;
  const s=glassProductByCode('6CLEAR');if(!glassProductById('GP-REED'))DB.glassProduct.push(normalizeGlassProduct(Object.assign(JSON.parse(JSON.stringify(s)),{id:'GP-REED',code:'6REED',name:'Reeded',shortName:'6REED',substrate:'patterned',pattern:'long',salePriceTempered:14.5,salePriceAnnealed:12})));
  window.ptOrder=()=>{oqReset();const g=glassProductById('GP-REED'),s=glassProductByCode('6CLEAR'),c=oqCustomer({legalName:'Pattern Ltd',code:'PT-1'});tab='sales';salesOrderNew('order');
   const set=(m,l)=>m.panes.forEach((x,i)=>Object.assign(x,{glassProductId:l[i].id,thicknessMm:6,heatTreatmentId:'HT-AN',priceOverride:null}));salesSetUnitType('single');set(soDraft.makeups[0],[g]);
   [['double',[s,g]],['double',[g,g]],['single',[s]]].forEach(([k,l])=>{salesAddMakeup();salesSetUnitType(k);set(soDraft.makeups[soDraft.makeups.length-1],l);});
   soDraft.lines=[0,1,2,3,0].map((i,k)=>normalizeSalesOrderLine({makeupId:soDraft.makeups[i].id,width16:24*16,height16:72*16,qty:2,mark:'L'+k}));soDraft.lines.forEach(l=>{salesEnsureLineShape(l);salesLineChargeRows(l).forEach(r=>{salesEnsureChargePricing(l,r).orderRate=.01;});});
   salesSelectMakeup(soDraft.makeups[0].id);salesApplyCustomerDefaults(c.id);soDraft.customerPo='PT';if(!salesOrderSave())throw new Error(salesOrderErrorBox().textContent);const id=soDraft.id;salesDraftDrop();return id;};
  window.ptSee=()=>soDraft.lines.map(l=>l.pattern?JSON.stringify(l.pattern).replace(/"/g,''):'');
 });
 await prep();

 eq('Data: Pattern on the sheet — список у любого стекла, по умолчанию пусто, и у patterned тоже: направление задаёт человек',await p.evaluate(async()=>{
  const at=code=>glassPatternOf(glassProductByCode(code)),edit=(code,v)=>{navGo('masterdata');mdCatalogGo('glassProduct');mdGlassEdit(glassProductByCode(code).id);render();const s=document.getElementById('md_pattern'),was=s.value;if(v){s.value=v;mdGlassSave();}return [was,at(code)];};
  const raw=normalizeGlassProduct(Object.assign({},glassProductById('GP-REED'),{pattern:undefined})),out=['pattern' in raw,'pattern' in normalizeGlassProduct(glassProductByCode('6CLEAR'))];
  out.push(edit('6REED','short'),edit('6REED','none'),edit('6CLEAR','long'),glassPatternOf(normalizeGlassProduct(glassProductByCode('6CLEAR'))),edit('6CLEAR','none'),edit('6REED','long'));
  edit('6REED');out.push([...document.getElementById('md_pattern').options].map(o=>o.textContent));return out;}),
  [false,false,['long','short'],['short',''],['none','long'],'long',['long',''],['none','long'],['none','≡ long side','||| short side']]);

 eq('колонка Direction: стрелка у каждого узорного стекла, у обычного пусто; в заказе без узорного её нет',await p.evaluate(()=>{
  const id=ptOrder();salesOrderEdit(id);render();const n=[...document.querySelectorAll('td.so-dir-cell')].map(c=>c.querySelectorAll('button').length),has=salesOrderScreenColumns();soDraft.lines=soDraft.lines.filter(l=>!salesPatternLites(l).length);render();
  const r=[n,has.indexOf('direction')===has.indexOf('mark')+1,salesOrderScreenColumns().includes('direction'),!!document.querySelector('[data-column="direction"]')];salesDraftDrop();return r;}),[[1,1,2,0,1],true,false,false]);

 const id=await p.evaluate(()=>{const id=ptOrder();salesOrderEdit(id);render();return id;});await p.waitForTimeout(150);
 const press=async s=>{await p.locator(s).first().scrollIntoViewIfNeeded();await p.locator(s).first().click();return p.evaluate(()=>ptSee());};
 const row=n=>`tr[data-metrics-line-id]:nth-of-type(${n}) td.so-dir-cell button`;
 eq('щелчок по стрелке — эта строка; ещё раз — обратно',[await press(row(1)),await press(row(1))],[['{0:h}','','','',''],['','','','','']]);
 await p.evaluate(()=>{[0,1,3].forEach(i=>salesToggleLine(soDraft.lines[i].id,true));});
 eq('отмечены строки — меняются все отмеченные, у юнита — его узорное стекло; строка без узора пропущена',await press(row(1)),['{0:h}','{1:h}','','','']);
 await p.evaluate(()=>{soSelectedLines=new Set();});
 eq('два узорных стекла в юните — у каждого своё',await press(row(3)+'[data-pattern-lite="1"]'),['{0:h}','{1:h}','{1:h}','','']);
 eq('кнопки ↕ ↔ в шапке — все видимые строки, с отметками — только отмеченные; залита та, что у всех; только для чтения — ничего',await (async()=>{
  const on=()=>p.evaluate(()=>[...document.querySelectorAll('[data-pattern-set]')].map(b=>b.classList.contains('on')?b.dataset.patternSet:'').join('')),out=[await press('[data-pattern-set="v"]'),await on(),await press('[data-pattern-set="h"]'),await on()];
  await p.evaluate(()=>{salesToggleLine(soDraft.lines[0].id,true);salesToggleLine(soDraft.lines[2].id,true);});out.push(await press('[data-pattern-set="v"]'));await p.evaluate(()=>salesBulkClear());out.push(await on(),await press('[data-pattern-set="h"]'));
  /* Включён фильтр строк — только видимые; заказ только для чтения — ничего. */
  await p.evaluate(()=>{soDraft.lines[0].onHold=true;salesSetServiceFilter('hold');});out.push(await press('[data-pattern-set="v"]'));await p.evaluate(()=>{salesSetServiceFilter('all');soDraft.lines[0].onHold=false;});out.push(await press('[data-pattern-set="h"]'));
  out.push(await p.evaluate(()=>{const was=soDraft.status;soDraft.status='closed';salesPatternFlip(soDraft.lines[0].id,0);salesPatternSetAll('v');const v=ptSee();soDraft.status=was;render();return v;}));return out;})(),
  [['','','','',''],'v',['{0:h}','{1:h}','{0:h,1:h}','','{0:h}'],'h',['','{1:h}','','','{0:h}'],'',['{0:h}','{1:h}','{0:h,1:h}','','{0:h}'],['','{1:h}','{0:h,1:h}','','{0:h}'],['{0:h}','{1:h}','{0:h,1:h}','','{0:h}'],['{0:h}','{1:h}','{0:h,1:h}','','{0:h}']]);
 eq('Save и F5: направление на месте; в батче строка заперта',await (async()=>{
  const ok=await p.evaluate(()=>{salesPatternFlip(soDraft.lines[4].id,0);return salesOrderSave();});await p.evaluate(()=>storageFlush());await p.reload();await p.evaluate(()=>window.storageReady);
  const kept=await p.evaluate(id=>salesRecord(id).lines.map(l=>l.pattern?JSON.stringify(l.pattern).replace(/"/g,''):''),id);await require('./optimization-fixture')(p);await prep();
  const locked=await p.evaluate(id=>{window.said=[];window.alert=m=>said.push(m);window.confirm=()=>true;oqThrough(id,'verified');glassBatchAssign(glassBatchRows([salesRecord(id)]).filter(r=>r.glassId==='GP-REED'),{});salesOrderEdit(id);render();const a=JSON.stringify(soDraft.lines[0].pattern);salesPatternFlip(soDraft.lines[0].id,0);salesPatternSetAll('v');
   const l=JSON.parse(JSON.stringify(soDraft.lines[0]));delete l.pattern;const r=[JSON.stringify(soDraft.lines[0].pattern)===a,said.length>0,salesLockedLineSnapshot(soDraft,l)!==salesLockedLineSnapshot(soDraft,soDraft.lines[0])];salesDraftDrop();return r;},id);return [ok,kept,locked];})(),
  [true,['{0:h}','{1:h}','{0:h,1:h}','',''],[true,true,true]]);

 eq('стикер и бумага клиента: куда идёт рисунок, у обычного стекла — ничего',await p.evaluate(id=>{
  const o=salesRecord(id),st=(n,i)=>{const l=o.lines[n],c=glassBatchComponents(o,l).filter(x=>!x.missing)[i];return stkGlassText(stkGlassData('production',o,l,c,1,{}).glass,{code:true});},it=n=>{const x={sub:[]};docItemDetails(x,{},o.lines[n],null,o);return x.sub.map(s=>s.text);};
  return [st(0,0),st(1,0),st(1,1),st(4,0),it(0),it(2),it(3),it(4)];},id),['6REED · Pattern ↔ 24″','6CLEAR','6REED · Pattern ↔ 24″','6REED · Pattern ↕ 72″',['Pattern along width'],['Lite 1 pattern along width · Lite 2 pattern along width'],[],['Pattern along height']]);

 eq('чертёж строки: рёбра под нужным углом, на листе печати чертёж не раздулся; у обычного стекла рёбер нет',await p.evaluate(id=>{
  const o=salesRecord(id),see=(n,lite)=>{const x=salesLineDrawing(o.lines[n],null,lite,o),h=x&&x.html||'',d=document.createElement('div');d.innerHTML=h;document.body.append(d);const L=[...d.querySelectorAll('.shape-pattern line')],g=d.querySelector('.shape-sheet-glass').getBBox(),r=d.querySelector('.shape-pattern'),b=r&&r.getBBox(),q=L[2];
   const out=[L.length>8,q?Math.round(Math.abs(Math.atan2(q.getAttribute('y2')-q.getAttribute('y1'),q.getAttribute('x2')-q.getAttribute('x1'))*180/Math.PI)):null,!b||b.width<=g.width+1&&b.height<=g.height+1];d.remove();return out;};return [see(0),see(4),see(3)];},id),[[true,0,true],[true,90,true],[false,null,true]]);

 /* Владелец, 22.12.2026: «переживаю, что лезвия начнут вырезать этот паттерн» — рисунка нет ни на листе раскроя, ни в файлах станков и DXF. */
 eq('раскрой и станки: линий рисунка нет, файлы — как у обычного стекла',await p.evaluate(()=>{
  const make=kind=>{oqReset();DB.shapeDef=[];DB.cutPlan=[];DB.glassBatch=[];const g=kind?glassProductById('GP-REED'):glassProductByCode('6CLEAR');DB.glassSheet=['6REED','6CLEAR'].map(c=>normalizeGlassSheet({productCode:c,supplier:'Vitro',sheetWIn:130,sheetHIn:84,availability:'stock'}));
   const id=oqOrder(oqCustomer({code:'PT-M'}));salesDraftDrop();salesOrderEdit(id);salesSelectMakeup(soDraft.makeups[0].id);salesSetUnitType('single');Object.assign(soDraft.makeups[0].panes[0],{glassProductId:g.id,thicknessMm:6,heatTreatmentId:'HT-AN'});
   const def=newShapeDef('raked');def.w='40';def.h='60';def.id='SH-PT';Object.assign(def.params,{shortHeight:'48'});const l=normalizeSalesOrderLine({makeupId:soDraft.makeups[0].id,width16:640,height16:960,qty:3});def.ownerLineId=l.id;DB.shapeDef.push(normalizeShapeDef(def));l.shapeRef=normalizeShapeRef({id:def.id,revision:0});soDraft.lines=[l];if(kind)salesPatternSet(l,0,'h');
   salesLineChargeRows(l).forEach(r=>{salesEnsureChargePricing(l,r).orderRate=.01;});if(!salesOrderSave())throw new Error(salesOrderErrorBox().textContent);salesDraftDrop();oqThrough(id,'verified');const b=glassBatchAssign(glassBatchRows([salesRecord(id)]),{});cutPlanReset(b.number);cutPlanRun(b.number);
   const G=cutPlanFor(b.number).groups[0],file=m=>{const t=cutTrialSheet(b.number,G.glass,1,m),d=m==='maver'?cutTrialMaver(t):cutTrialDisai(t);if(d.error)throw new Error(d.error);return d.data.replace(/6REED|6CLEAR/g,'GLASS').split('\r\n').filter(x=>!/NAME|DATE|TIME|FILE|;|\(/i.test(x)).join('\n');};
   const r=ShapeModule.compute(DB.shapeDef.find(x=>x.id==='SH-PT'));navGo('optimization');cutUiOpenBatch(b.number);render();
   return {maver:file('maver'),disai:file('disai'),dxf:ShapeModule.finishedDxf(r)+ShapeModule.genericDxf(r),screen:document.querySelectorAll('.cut-svg .shape-pattern').length,lines:document.querySelectorAll('.cut-svg line,.cut-svg polygon,.cut-svg rect').length};};
  const a=make(false),b=make(true);return [a.maver===b.maver&&a.maver.length>200,a.disai===b.disai&&a.disai.length>200,a.dxf===b.dxf,b.screen,a.lines===b.lines];}),[true,true,true,0,true]);

 /* Фигура: настоящие щелчки. */
 await p.evaluate(()=>{const id=ptOrder();salesOrderEdit(id);const K=ShapeSketch,S=K.empty(),ids=[[0,0],[60,24],[60,48],[0,24]].map(q=>K.addPt(S,q[0],q[1]).id);ids.forEach((x,i)=>K.addSide(S,x,ids[(i+1)%4]));window.ptIds=ids;salesOrderConfigureShape(0);shapeSketchSave(S);render();});await p.waitForTimeout(250);
 const side=async i=>{const at=await p.evaluate(i=>{const T=shapeRefPickTransform(),e=shapeLayPickEdges()[i],svg=document.querySelector('.shape-drawn-production-interactive'),a=shapeAt(T,e.a),q=shapeAt(T,e.b),z=svg.createSVGPoint();z.x=(a[0]+q[0])/2;z.y=(a[1]+q[1])/2;const s=z.matrixTransform(svg.getScreenCTM());return [s.x,s.y];},i);await p.mouse.click(at[0],at[1]);};
 const lie=()=>p.evaluate(()=>[shapeLayModeOf(sDraft),shapePatternDeg(),Math.round(sDraft.source.preview.width16/16),Math.round(sDraft.source.preview.height16/16),document.querySelector('[data-shape-pattern] button.on').title]);
 eq('фигура: Direction вместо Orientation, новая — как нарисована; Pick edge кладёт её на сторону, рисунок вдоль; ↕ — снова как нарисована',await (async()=>{
  const out=[await p.evaluate(()=>document.querySelector('.shape-lay-row label').textContent),await lie()];await p.locator('[data-shape-pattern] button',{hasText:'Pick edge'}).click();await side(0);out.push(await lie());
  await p.evaluate(()=>shapePatternChoose(0,'v'));out.push(await lie());await p.locator('[data-shape-pattern] button',{hasText:'Pick edge'}).click();await side(0);out.push(await p.evaluate(()=>soDraft.lines[0].pattern||null));return out;})(),
  ['Direction',['drawn',90,60,48,'Along height'],['edge',0,74,22,'Along an edge'],['drawn',90,60,48,'Along height'],null]);
 eq('Save фигуры — направление в строке, рез по лежащей фигуре; правка чертежа держит сторону; Cancel ничего не меняет',await p.evaluate(()=>{
  const out=[],l=()=>soDraft.lines[0],cut=()=>{const c=salesEffectiveCuttingPlan(l(),salesLineGeometryShape(l()),soDraft).lites[0];return c.cutW>c.cutH*3;};saveShape();out.push(l().pattern,cut());
  salesOrderConfigureShape(0);const T=ShapeSketch.clone(sDraft.source.sketch);T.V[ptIds[0]]={r:3};shapeSketchSave(T);saveShape();out.push(l().pattern,cut());
  salesOrderConfigureShape(0);shapePatternChoose(0,'v');out.push(shapePatternDeg());cancelShapeEdit();if(typeof salesBridgeCancel==='function')salesBridgeCancel('shape');out.push(l().pattern,cut());return out;}),[{0:'h'},true,{0:'h'},true,90,{0:'h'},true]);
 eq('два узорных стекла в юните: фигура одна — Pick edge ставит вдоль обоим; у готовой формы только ↕ и ↔',await p.evaluate(()=>{
  const n=soDraft.lines.findIndex(l=>salesPatternLites(l).length===2);salesOrderConfigureShape(n);const K=ShapeSketch,S=K.empty(),ids=[[0,0],[60,24],[60,48],[0,24]].map(q=>K.addPt(S,q[0],q[1]).id);ids.forEach((x,i)=>K.addSide(S,x,ids[(i+1)%4]));shapeSketchSave(S);render();
  const e=shapeLayEdges(shapeLayFrom(sDraft),sDraft.source.preview.segments).sort((a,b)=>b.len-a.len)[0],r=shapeLaySet(sDraft,'edge',e.i);shapePatternPut(null,'h');saveShape();const out=[r.ok,soDraft.lines[n].pattern];
  salesOrderConfigureShape(4);setShapeType('raked');render();out.push([...document.querySelectorAll('[data-shape-pattern] button')].map(b=>b.title));shapePatternChoose(0,'h');saveShape();out.push(soDraft.lines[4].pattern);return out;}),[true,{0:'h',1:'h'},['Along height','Along width'],{0:'h'}]);
 eq('ошибок страницы нет',t.errs,[]);await t.c.close();
};
