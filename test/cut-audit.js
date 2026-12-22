/* Рез и DXF по аудиту 22.12.2026: зеркальное стекло и Safety Border (№10), Stamp и Pick edge после Save в 2D sketch (№11, №12),
   лишняя линия в DXF (№13), дуги на тупом углу (№26), остаток в сток (№33), кривые в файле не в дюймах (№34). */
module.exports=async function({page,eq}){
 console.log('cut audit');const t=await page(undefined,{width:1500,height:950}),p=t.p;await require('./optimization-fixture')(p);
 await p.evaluate(()=>{
  window.alert=m=>{(window.caSaid=window.caSaid||[]).push(String(m));};window.confirm=()=>true;
  window.caSaidNow=()=>(window.caSaid||[]).splice(0);
  window.caRail=[[0,0],[60,24],[60,48],[0,24]];
  window.caSketch=V=>{const K=ShapeSketch,S=K.empty(),ids=V.map(q=>K.addPt(S,q[0],q[1]).id);ids.forEach((id,i)=>K.addSide(S,id,ids[(i+1)%ids.length]));cancelShapeEdit();tab='configurators';openShapeNew('rectangle');sDraft.thickness='6';return {S,ids};};
  /* Какая сторона чертежа лежит на низу. */
  window.caOn=()=>{const src=sDraft.source,P=src.preview.points,B=src.preview.segments;let on='';B.forEach((s,j)=>{const n=j+1<B.length?B[j+1].at:P.length,a=P[s.at],b=P[n%P.length];if(s.kind==='line'&&Math.abs(a[1])<1e-3&&Math.abs(b[1])<1e-3)on=src.keys[j];});return on;};
  const L=(a,b)=>['0','LINE','8','0','10',a[0],'20',a[1],'11',b[0],'21',b[1]];
  window.caLines=V=>V.map((q,i)=>L(q,V[(i+1)%V.length]));window.caLine=L;
  window.caFile=(E,units)=>['0','SECTION','2','HEADER','9','$INSUNITS','70',units||1,'0','ENDSEC','0','SECTION','2','ENTITIES'].concat(...E,['0','ENDSEC','0','EOF']).join('\n');
  window.caCount=x=>['LINE','ARC','POLYLINE'].map(k=>k+' '+(x.match(new RegExp('\\n'+k+'\\n','g'))||[]).length).join(', ');
 });

 eq('№10: у зеркального стекла Safety Border — у той же стороны стекла, что у первого; заготовка та же',await p.evaluate(()=>{
  cancelShapeEdit();tab='configurators';openShapeNew('custom');sDraft.thickness='6';sDraft.polygon=[[0,0],[40,0],[40,60],[10,60]].map((q,i)=>({id:'PV'+(i+1),x:String(q[0]),y:String(q[1])}));
  sDraft.lites={1:{mirror:true,inset:{},edgeOps:{}}};const def=normalizeShapeDef(JSON.parse(JSON.stringify(sDraft)));cancelShapeEdit();
  const id=oqOrder(oqCustomer({code:'CA-1'}));salesDraftDrop();salesOrderEdit(id);salesSelectMakeup(soDraft.makeups[0].id);salesSetUnitType('double');soDraft.makeups[0].panes.forEach(x=>{x.heatTreatmentId='HT-AN';});
  const l=normalizeSalesOrderLine({makeupId:soDraft.makeups[0].id,width16:640,height16:960,qty:1});def.id='SH-CA-1';def.ownerLineId=l.id;DB.shapeDef.push(normalizeShapeDef(def));l.shapeRef=normalizeShapeRef({id:def.id,revision:def.revision||0});soDraft.lines=[l];
  const pl=salesEffectiveCuttingPlan(l,salesLineGeometryShape(l),soDraft),out=pl.lites.map(z=>({m:!!z.mirrored,pad:z.footprint.pad,need:shapeBorderFootprint(z.cuttingPoints,z.safetyBorder).pad,size:z.footprint.width+' × '+z.footprint.height}));salesDraftDrop();return out;
 }),[{m:false,pad:{left:1,right:0,top:0,bottom:0},need:{left:1,right:0,top:0,bottom:0},size:'41 × 60'},{m:true,pad:{left:0,right:1,top:0,bottom:0},need:{left:0,right:1,top:0,bottom:0},size:'41 × 60'}]);

 eq('№11: фигура лежит на кромке, на ней Stamp — Save без правок её не поворачивает; без Stamp — как было',await p.evaluate(()=>[true,false].map(stamp=>{
  const {S}=caSketch(caRail);shapeSketchSave(S);if(stamp){sDraft.features=[Object.assign(newShapeFeature('stamp',{}),{x:'6',y:'4'})];sDraft=normalizeShapeDef(sDraft);}
  const look=()=>sDraft.w+' × '+sDraft.h+' '+sDraft.source.lay.mode+(sDraft.features||[]).map(f=>' '+f.x+','+f.y).join(''),a=look();caSaidNow();shapeSketchSave(ShapeSketch.clone(sDraft.source.sketch));return [a,look()===a,caSaidNow()];})),
  [['73 9/16 × 22 5/16 auto 6,4',true,[]],['73 9/16 × 22 5/16 auto',true,[]]]);

 eq('№12: Pick edge — та же кромка после радиуса и среза на другом углу; кромку удалили — Auto и сообщение',await p.evaluate(()=>{
  const out={},go=(edge,mut)=>{const {S,ids}=caSketch(caRail);shapeSketchSave(S);shapeLaySet(sDraft,'edge',edge);const on=caOn(),T=ShapeSketch.clone(sDraft.source.sketch);mut(T,ids);caSaidNow();shapeSketchSave(T);return on!==''&&caOn()===on&&sDraft.source.lay.mode==='edge';};
  out.radius=[0,1,2,3].map(e=>go(e,(T,ids)=>{T.V[ids[0]]={r:3};}));out.clip=[0,1,2,3].map(e=>go(e,(T,ids)=>{T.V[ids[1]]={c1:2,c2:2};}));
  const {S}=caSketch(caRail);shapeSketchSave(S);shapeLaySet(sDraft,'edge',1);const other=caSketch([[0,0],[50,0],[50,30],[0,40]]).S;
  /* Другой чертёж — ни одной прежней стороны. */
  const keep=JSON.parse(JSON.stringify(other).replace(/"(p|e)(\d+)"/g,(m,k,n)=>'"'+k+(+n+40)+'"'));shapeSketchSave(S);shapeLaySet(sDraft,'edge',1);caSaidNow();shapeSketchSave(keep);out.gone=[sDraft.source.lay.mode,caSaidNow().some(x=>x.includes('The edge the shape lay on is gone. Orientation is Auto now.'))];return out;
 }),{radius:[true,true,true,true],clip:[true,true,true,true],gone:['auto',true]});

 eq('№13: лишняя линия от угла к углу — отказ с местом при любом порядке линий, другой фигуры нет; линия в стороне и внутри — как раньше',await p.evaluate(()=>{
  const V=[[0,0],[36,0],[36,76],[30,76],[30,84],[0,84]],E=caLines(V),extra=caLine([36,76],[30,84]);let seed=5;const R=()=>(seed=(seed*16807)%2147483647)/2147483647;let bad=0,ok=0;
  for(let k=0;k<400;k++){const X=E.concat([extra]);for(let i=X.length-1;i>0;i--){const j=Math.floor(R()*(i+1));[X[i],X[j]]=[X[j],X[i]];}const r=shapeParseFusionDxf(caFile(X));if(r.ok)ok++;else if(!/extra line|not closed/.test(r.error))bad++;}
  const at=shapeParseFusionDxf(caFile(E.concat([extra]))).error,free=shapeParseFusionDxf(caFile(E.concat([caLine([5,5],[5,40])])));
  return {ok,bad,at,free:[free.ok,free.ok&&free.preview.points.length,free.notes]};
 }),{ok:0,bad:0,at:'DXF has an extra line at a corner near X 36″, Y 76″. Delete it and load the file again.',free:[true,6,['1 open line was ignored.']]});

 eq('№26: радиус на тупом углу — Finished DXF прямыми и дугами, не точками',await p.evaluate(()=>{
  const {S,ids}=caSketch([[0,0],[60,0],[60,30],[30,36.625],[0,30]]);S.V[ids[3]]={r:12};S.V[ids[0]]={r:2};shapeSketchSave(S);const x=ShapeModule.dxfProductionResult(sDraft);return [x.valid,caCount(ShapeModule.finishedDxf(x))];
 }),[true,'LINE 5, ARC 2, POLYLINE 0']);

 eq('№34: круг Ø 48″ — точек поровну и прогиб хорды меньше 1/1024″ в дюймах, мм, метрах и футах',await p.evaluate(()=>[[1,1],[4,25.4],[6,.0254],[2,1/12]].map(([u,k])=>{
  const r=shapeParseFusionDxf(caFile([['0','CIRCLE','8','0','10',24*k,'20',24*k,'40',24*k]],u));if(!r.ok)return r.error;const P=r.preview.points;
  return [P.length,Math.max(...P.map((a,i)=>{const b=P[(i+1)%P.length];return 24-Math.hypot((a[0]+b[0])/2-24,(a[1]+b[1])/2-24);}))<1/1024];})).then(r=>r.map(x=>[x[0]===r[0][0],x[1]])),[[true,true],[true,true],[true,true],[true,true]]);

 eq('№33: остаток в сток оставил полоску тоньше Min dist — записан и сказано; на заводских настройках молчит',await p.evaluate(()=>[false,true].map(thin=>{
  DB.glassSheet=[normalizeGlassSheet({productCode:'6CLEAR',supplier:'Vitro',sheetWIn:130,sheetHIn:96,availability:'stock'})];
  const id=oqOrder(oqCustomer({code:'CA-S'+(thin?1:0)}),{customerPo:'CA-'+thin});salesDraftDrop();salesOrderEdit(id);soDraft.makeups[0].panes.forEach(x=>{x.heatTreatmentId='HT-AN';});soDraft.lines=[normalizeSalesOrderLine({makeupId:soDraft.makeups[0].id,width16:60*16,height16:50*16,qty:1})];
  soDraft.lines.forEach(l=>salesLineChargeRows(l).forEach(r=>{salesEnsureChargePricing(l,r).orderRate=.01;}));if(!salesOrderSave())return salesOrderErrorBox().textContent;salesDraftDrop();oqThrough(id,'verified');
  const b=glassBatchAssign(glassBatchRows([salesRecord(id)]),{});if(thin){cutPlanReset(b.number);cutSetParam(b.number,'6CLEAR','borderX','1/2');cutSetParam(b.number,'6CLEAR','borderY','1/2');}cutPlanRun(b.number);
  const g=cutPlanFor(b.number).groups[0],n=g.sheets[0].offcuts.length,r=[];for(let i=0;i<n;i++){const x=cutStockTake(b.number,g.glass,g.sheets[0].no,0);r.push(!x.ok?x.error:x.warn||'');}
  const s=cutPlanFor(b.number).groups[0].sheets[0];return [n>0,s.stock.length===n,r.some(x=>x.startsWith('Leaves a strip thinner than Min dist'))===!cutSheetCutsFor(cutPlanFor(b.number).groups[0],s).ok,r.some(Boolean)];})),
  [[true,true,true,false],[true,true,true,true]]);

 eq('стёкла не висят над пустой полосой: сдвинуты вниз, лист режется, листов и годного остатка столько же',await p.evaluate(()=>{
  oqReset();DB.shapeDef=[];DB.glassSheet=[normalizeGlassSheet({productCode:'6CLEAR',supplier:'Vitro',sheetWIn:130,sheetHIn:84,availability:'stock'})];
  const id=oqOrder(oqCustomer({code:'CA-D'}));salesDraftDrop();salesOrderEdit(id);salesSelectMakeup(soDraft.makeups[0].id);salesSetUnitType('single');soDraft.makeups[0].panes.forEach(x=>{x.heatTreatmentId='HT-AN';});
  soDraft.lines=[[72,24,8],[30,36,10],[60,18,12],[34,28,8]].map(([w,h,q])=>normalizeSalesOrderLine({makeupId:soDraft.makeups[0].id,width16:w*16,height16:h*16,qty:q}));soDraft.lines.forEach(l=>salesLineChargeRows(l).forEach(r=>{salesEnsureChargePricing(l,r).orderRate=.01;}));
  if(!salesOrderSave())return salesOrderErrorBox().textContent;salesDraftDrop();oqThrough(id,'verified');const b=glassBatchAssign(glassBatchRows([salesRecord(id)]),{});cutPlanReset(b.number);cutSetParam(b.number,'6CLEAR','rotate',false);cutPlanRun(b.number);
  const g=cutPlanFor(b.number).groups[0],pr=cutGroupParams(g,g.sheets[0].size),u=cutUsable(g.sheets[0].size||g.sheet,pr);
  const hang=g.sheets.flatMap(s=>s.pieces.filter(p=>p.y>u.y0+1e-6&&!s.pieces.some(q=>q!==p&&q.x<p.x+p.w-1e-6&&p.x<q.x+q.w-1e-6&&Math.abs(q.y+q.h-p.y)<1e-6))).length;
  return [g.sheets.length,hang,g.sheets.every(s=>cutSheetCutsFor(g,s).ok),Math.round(g.sheets.reduce((n,s)=>n+s.offcuts.reduce((m,o)=>m+o.w*o.h,0),0)/144)];}),[6,0,true,77]);
};
