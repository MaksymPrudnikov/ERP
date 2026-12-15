/* Fabrication: отсчёт и выгрузка (находки владельца 11.12.2026, PR A).
   №1 «поставил 20 снизу, а оно сменило на 16 сверху» — сторона отсчёта остаётся той, от которой ввели; №5 «нет по центру
   стекла» — Center у окна, отверстия, штампа и фурнитуры; №4 «отверстие 3 × 3 я не получил» — отверстия Fabrication в
   Finished DXF «With cutouts»; №8 «удалил радиус — Invalid Shape: missing edge R:BR» — кромка уходит вместе с радиусом. */
module.exports=async function({page,eq}){
 console.log('fabrication refs');const t=await page(undefined,{width:1600,height:950}),p=t.p;
 await p.evaluate(()=>{
  window.frOpen=(type,mod)=>{cancelShapeEdit();tab='configurators';openShapeNew(type);sDraft.thickness='10';if(mod)mod(sDraft);sDraft=normalizeShapeDef(sDraft);render();};
  window.frHole=o=>shapeNormalizeManufacturingItem(Object.assign({id:'mi-'+Math.random().toString(36).slice(2,7),type:'hole',diameter:'1/2'},o));
  window.frValid=()=>{const x=shapeDraftResult();return x.valid?'valid':'INVALID: '+(x.errors||[x.reason]).join('; ');};
 });
 eq('№1: окно — «20 снизу» остаётся снизу, «36 слева» на ширине 40 — слева; после смены высоты 36 → 40 — те же 20 снизу; штамп (встаёт справа) — 34 справа',await p.evaluate(()=>{
  frOpen('rectangle',d=>{d.w='40';d.h='36';});addShapeFeature('cutout');
  const f=sDraft.features.find(x=>x.type==='cutout'),i=sDraft.features.indexOf(f),st=()=>{const q=shapeCutoutCenterPosition(f,shapeManufacturingGeometry());return q.hRef+' '+q.hDistance+' / '+q.vRef+' '+q.vDistance;};
  shapeSetCutoutCenter(i,'v','20');const v20=st();shapeSetCutoutCenter(i,'h','36');const h36=st();shapeGeometryEdit(()=>{sDraft.h='40';});const h40=st();
  addShapeFeature('stamp');const s=sDraft.features.find(x=>x.type==='stamp'),si=sDraft.features.indexOf(s);shapeSetPointAnnotationDistance(si,'h','34','Stamp');
  const sp=shapeStampPosition(s,shapeManufacturingGeometry());
  return {v20,h36,h40,stamp:sp.hRef+' '+sp.hDistance};
 }),{v20:'left 10 / bottom 20',h36:'left 36 / bottom 20',h40:'left 36 / bottom 20',stamp:'right 34'});
 /* Center переделан 11.12.2026 (вторая пачка): «опция центр должна располагать по центру стекла, и размеры идут от края» —
    посередине, живая привязка, размер обычный — от левой кромки / от низа; ввели число — Left / Bottom. */
 eq('№5: Center — окно посередине (40 → 20, ширина 50 → 25), размер от левой кромки; ввели 12 — Left 12; пара — середина пары посередине, размер до первого центра; клема — середина кромки (36 → 18, 40 → 20), ввели 5 — от низа; знака ℄ нет; старый Center не посередине — Left на том же месте',await p.evaluate(()=>{
  const said=[];const al=window.alert;window.alert=m=>said.push(m);
  frOpen('rectangle',d=>{d.w='40';d.h='36';});addShapeFeature('cutout');
  const f=sDraft.features.find(x=>x.type==='cutout'),i=sDraft.features.indexOf(f),cx=()=>+f.x+inch(f.width)/2;
  shapeSetCutoutCenter(i,'h','-3');const minusLeft=said.length;
  shapeSetDimRef(f.id,'h','center');const c20=cx(),shown=shapeCutoutCenterPosition(f,shapeManufacturingGeometry());
  shapeGeometryEdit(()=>{sDraft.w='50';});render();const w50=cx();
  shapeSetCutoutCenter(i,'h','12');const typed=[cx(),shapeDimRef(sDraft,f.id,'h','')];
  sDraft.manufacturingItems=[frHole({id:'mi-pair',x:3,y:3,count:2,spacing:6,axis:'horizontal'}),shapeNormalizeManufacturingItem({id:'mi-cl',type:'clamp',edge:'left',distance:10})];render();
  shapeSetManufacturingHoleReference('mi-pair','h','center');const pair=[sDraft.manufacturingItems[0].x,shapeManufacturingHolePosition(sDraft.manufacturingItems[0]).hDistance];
  const saved=normalizeShapeDef(JSON.parse(JSON.stringify(sDraft))).manufacturingItems[0].hRef;
  shapeSetDimRef('mi-cl','e','mid');const cl=sDraft.manufacturingItems[1].distance;shapeGeometryEdit(()=>{sDraft.h='40';});render();const cl40=sDraft.manufacturingItems[1].distance;
  shapeSetManufacturingDistance('mi-cl','5');const cl5=[sDraft.manufacturingItems[1].distance,shapeMiRef('mi-cl')];
  render();const marks=document.querySelectorAll('.shape-ref-center').length;
  sDraft.manufacturingItems[0].hRef='center';sDraft.manufacturingItems[0].x=7;sShapeCenterMigrate=true;render();const old=[sDraft.manufacturingItems[0].hRef,sDraft.manufacturingItems[0].x];
  window.alert=al;
  return {minusLeft,c20,shown:shown.hRef+' '+shown.hDistance,w50,typed,pair,saved,cl,cl40,cl5,marks,old};
 }),{minusLeft:1,c20:20,shown:'center 20',w50:25,typed:[12,'left'],pair:[22,22],saved:'center',cl:18,cl40:20,cl5:[5,'start'],marks:0,old:['left',7]});
 eq('№4: стекло только с отверстиями — окно No / With cutouts есть; Hole 3 × 3 и пара — CIRCLE, отверстие поперёк кромки — дуга контура; за стеклом — предупреждение, в файл не идёт',await p.evaluate(()=>{
  frOpen('rectangle',d=>{d.w='48';d.h='36';});sDraft.manufacturingItems=[frHole({x:3,y:3}),frHole({x:.1,y:20,diameter:'1'}),frHole({x:20,y:30,count:2,spacing:6,axis:'horizontal'}),frHole({x:60,y:3})];render();
  const r=shapeDraftResult(),hw=shapeHwGlassCuts(r.cutting.finishedPoints,[]),txt=ShapeModule.finishedDxf(r,hw);
  return {dialog:shapeHwDxfCuts(),circles:(txt.match(/\nCIRCLE\n/g)||[]).length,arcs:(txt.match(/\nARC\n/g)||[]).length,points:/POLYLINE/.test(txt),valid:r.valid,warn:(r.warns||[]).filter(w=>/Hole at/.test(w))};
 }),{dialog:true,circles:3,arcs:1,points:false,valid:true,warn:['Hole at 60″, 3″: the center is outside the glass — not in the DXF.']});
 eq('№8: радиус после AR — с той же обработкой, дуга «R · BR»; смена угла и удаление — кромка уходит со всем (обработка, припуск, бордер), фигура рабочая; старая запись — предупреждение; Custom без вершины и Smart с угловым блоком — рабочие; CNC на дуге у Smart держится',await p.evaluate(()=>{
  frOpen('rectangle',d=>{d.w='48';d.h='36';});shapeProdApplyConfiguredAR('CNC Shape Polish');addShapeFeature('radius');
  const rf=sDraft.features.find(f=>f.type==='radius'),i=sDraft.features.indexOf(rf);setShapeFeatureAndRender(i,'vertexId','BR');setShapeFeature(i,'radius','4');
  const ar=(sDraft.edgeOps['R:BR']||[]).map(o=>o.type).join(),names=Object.values(shapeEdgeNames(shapeDraftGeometry())).join(',');
  sDraft.edgeAllowances={'R:BR':'1/4'};sDraft.safetyBorderEdges={'R:BR':'1'};setShapeFeatureAndRender(i,'vertexId','TR');
  const corner=[frValid(),!!sDraft.edgeOps['R:BR'],!!sDraft.edgeAllowances['R:BR'],!!sDraft.safetyBorderEdges['R:BR']].join();
  removeShapeFeature(sDraft.features.indexOf(sDraft.features.find(f=>f.type==='radius')));const removed=frValid()+' '+Object.keys(sDraft.edgeOps).join('');
  sDraft.edgeOps['R:BL']=[{type:'CNC Shape Polish'}];const old=shapeDraftResult(),orphan=(old.valid?'valid':'INVALID')+' '+(old.warns||[]).filter(w=>/removed radius/.test(w)).length;delete sDraft.edgeOps['R:BL'];
  frOpen('custom');const v=sDraft.polygon[1].id;addShapeFeature('radius');setShapeFeatureAndRender(sDraft.features.indexOf(sDraft.features.find(f=>f.type==='radius')),'vertexId',v);removePolygonVertex(1);const custom=frValid()+' '+sDraft.features.filter(f=>f.type==='radius').length;
  frOpen('smart');addShapeFeature('radius');const sr=sDraft.features.find(f=>f.type==='radius');sDraft.edgeOps=sDraft.edgeOps||{};sDraft.edgeOps['R:'+sr.vertexId]=[{type:'CNC Shape Polish'}];render();const smartArc=!!sDraft.edgeOps['R:'+sr.vertexId];
  setShapeCorner(sr.vertexId.toLowerCase(),'single');Object.keys(sDraft.smart.extraEdges).forEach(id=>setShapeExtra(id,'1/2'));const sc=shapeDraftResult();
  return {ar,names,corner,removed,orphan,custom,smartArc,smartCorner:(sc.valid?'valid':'INVALID')+' '+(sc.warns||[]).filter(w=>/Radius at/.test(w)).length};
 }),{ar:'CNC Shape Polish',names:'A,D,C,R · BR,B',corner:'valid,false,false,false',removed:'valid ADCB',orphan:'valid 1',custom:'valid 0',smartArc:true,smartCorner:'valid 1'});
 /* Аудит 15.12.2026, пункт 6: все 10 функций правки размеров (shape-geometry-ui) идут через shapeGeometryEdit и носят
    своё имя — по нему действие экрана находит функцию. Нет функции в списке — ошибка при загрузке, тест упадёт весь. */
 eq('правка размеров: все 10 функций идут через shapeGeometryEdit и носят своё имя',await p.evaluate(()=>{
  const names=['setShapeField','setShapeParam','setShapeC','setShapeElbows','setShapeSimple','setShapeElbow',
   'setShapeCorner','setShapeCornerOffset','setShapeExtra','setShapeExtraOut'];
  const real=window.shapeGeometryEdit;
  let calls=0;
  window.shapeGeometryEdit=function(){calls++;};
  try{
   return names.filter(n=>{
    calls=0;
    window[n]();
    return calls!==1||window[n].name!==n;
   });
  }finally{
   window.shapeGeometryEdit=real;
  }
 }),[]);
};
