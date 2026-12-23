/* Одно стекло — одна цена, как бы фигуру ни ввели (аудит 23.12.2026, №1, 2, 4, 13). У DXF и 2D sketch ShapeModule.compute() отвечает
   valid:false, и Sandblast с зеркальными работами шли в счёт за 0, а Heat Soak — по габариту, когда у Custom — по контуру. */
module.exports=async function({page,eq}){
 console.log('shape-money');const t=await page();
 await require('./optimization-fixture')(t.p);
 await t.p.evaluate(()=>{
  const L=(a,b)=>['0','LINE','8','0','10',a[0],'20',a[1],'11',b[0],'21',b[1]],poly=q=>q.flatMap((x,i)=>L(x,q[(i+1)%q.length]));
  const dxf=q=>['0','SECTION','2','HEADER','9','$INSUNITS','70','1','0','ENDSEC','0','SECTION','2','ENTITIES'].concat(q.flatMap(poly),['0','ENDSEC','0','EOF']).join('\n')+'\n';
  /* Контур P (и вырезы cuts у файла) в общую форму строки: custom, dxf или sketch. */
  window.smDef=(kind,P,cuts)=>{
   const s=newShapeDef(kind==='custom'?'custom':'rectangle');
   if(kind==='custom')s.polygon=P.map((q,i)=>({id:'PV'+(i+1),x:String(q[0]),y:String(q[1])}));
   else if(kind==='dxf'){const r=shapeParseFusionDxf(dxf([P].concat(cuts||[])));if(!r.ok)throw new Error(r.error);s.source={kind:'dxf',fileName:'a.dxf',fileSize:9,uploadedAt:'2026-12-23T00:00:00Z',preview:r.preview};}
   else{const k=ShapeSketch.empty(),ids=P.map(q=>ShapeSketch.addPt(k,q[0],q[1]).id);ids.forEach((q,i)=>ShapeSketch.addSide(k,q,ids[(i+1)%ids.length],null));const m=shapeSketchPreview(k);s.source={kind:'dxf',fileName:SHAPE_SKETCH_NAME,fileSize:0,uploadedAt:'2026-12-23T00:00:00Z',preview:m.preview,sketch:k,keys:m.keys};}
   return normalizeShapeDef(s);};
  window.smOrder=(def,unit,change)=>{oqReset();const id=oqOrder(oqCustomer({legalName:'Money Co'}));salesOrderEdit(id);soDraft.lines=soDraft.lines.slice(0,1);salesSetUnitType(unit||'single');const l=soDraft.lines[0],m=salesMakeupById(soDraft,l.makeupId),g=glassProductByCode('6CLEAR');l.qty=1;
   m.panes.forEach(p=>Object.assign(p,{glassProductId:g.id,thicknessMm:6,heatTreatmentId:'HT-FT',heatSoak:false}));def=JSON.parse(JSON.stringify(def));def.id='SM-1';def.ownerLineId=l.id;if(change)change(def,m);const d=normalizeShapeDef(def);DB.shapeDef=DB.shapeDef.filter(x=>x.id!=='SM-1').concat(d);salesSyncLineFromShape(l,d);l.shapeRef=salesShapeRefFrom(d);touch();return l;};
  window.smRows=(l,re)=>salesLineChargeRows(l).filter(r=>re.test(r.key)).map(r=>[r.label,+r.basis.toFixed(4)]);
  window.smMark=(type,x)=>def=>{def.features=[Object.assign({id:'M1',type,x:'10',y:'10',coverage:'full',side:'front'},x)];};
  window.SM_TRI=[[0,0],[60,0],[0,48]];
 });
 eq('Sandblast, Mirror backer, sealant и Heat Soak: треугольник 60 × 48 через Custom, DXF и 2D sketch стоит одинаково — работы по стеклу 10 ft² и краю 185″, Heat Soak по прямоугольнику 20 ft² (владелец, 23.12.2026)',await t.p.evaluate(()=>{
  const go=k=>{const d=smDef(k,SM_TRI),out=['sandblast','mirrorbacker','mirrorsealant'].map(x=>{const l=smOrder(d,'single',smMark(x));return (smRows(l,/^FEATURE/)[0]||['no row']).concat(salesMoney(salesLineCommercialPrice(l,soDraft).unit));});
   const l=smOrder(d,'double',(s,m)=>{m.panes[0].heatSoak=true;});return out.concat([smRows(l,/^HEATSOAK/)[0]]);};
  const custom=go('custom');return {custom,dxf:JSON.stringify(go('dxf'))===JSON.stringify(custom),sketch:JSON.stringify(go('sketch'))===JSON.stringify(custom)};
 }),{custom:[['Sandblast · Full covered · #1',10,157.85],['Mirror Safety Backer',10,157.85],['Mirror Edge Sealant',185,130.8],['Heat Soak · Lite 1 · 6 mm',20]],dxf:true,sketch:true});
 eq('вырез внутри DXF — не стекло: Sandblast 60 × 48 без окна 10 × 10; у своей формы стекла — тоже, один раз; прямоугольник с Heat Soak — прежние 20 ft²; площадь стекла DXF для письма и Shipping — по контуру',await t.p.evaluate(()=>{
  const box=[[0,0],[60,0],[60,48],[0,48]],win=[[[20,20],[30,20],[30,30],[20,30]]],cut=smRows(smOrder(smDef('dxf',box,win),'single',smMark('sandblast')),/sandblast/);
  const l=smOrder(newShapeDef('rectangle'),'double',(d,m)=>{d.w='60';d.h='48';m.panes[1].heatSoak=true;}),own=salesDetachLiteShape(l.id,1),d=smDef('dxf',box,win);
  own.source=d.source;own.type=d.type;smMark('sandblast',{surface:3})(own);DB.shapeDef[DB.shapeDef.findIndex(x=>x.id===own.id)]=normalizeShapeDef(own);l.liteShapes['1']=salesShapeRefFrom(salesShapeByRef({id:own.id}));touch();
  const both=smRows(l,/sandblast|HEATSOAK/).sort();return {cut,both,area:salesLineAreaFt2(smOrder(smDef('dxf',SM_TRI)),soDraft)};
 }),{cut:[['Sandblast · Full covered · #1',19.3056]],both:[['Heat Soak · Lite 2 · 6 mm',20],['Sandblast · Full covered · #3',19.3056]],area:10});
 eq('готовое зеркало с backer или sealant отменили — клиент платит за сделанную работу, как у Sandblast; до SAND — без неё',await t.p.evaluate(()=>{
  const go=type=>{smOrder(smDef('custom',[[0,0],[60,0],[60,48],[0,48]]),'single',(d,m)=>{smMark(type)(d);m.panes[0].heatTreatmentId='HT-AN';});soDraft.customerPo='P';if(!salesOrderSave())throw new Error('save');const id=soDraft.id;salesDraftDrop();oqThrough(id,'batched');
   const o=()=>salesRecord(id),p=[...stationPieceIndex()].find(([k,h])=>h.orderId===id)[0],step=()=>{const w=stationPlace(stationGlass(p)).waiting;stationMove(w,stationCheck(w,p),{name:'A'},{});return w;},charge=()=>unitCharge(o(),o().lines[0],{pieces:[p]},null).charge,unit=salesMoney(salesLineCommercialPrice(o().lines[0],o()).unit);
   while(stationPlace(stationGlass(p)).waiting!=='SAND')step();const before=charge();step();return [before<unit,charge()===unit];};
  return ['mirrorbacker','mirrorsealant','sandblast'].map(go);
 }),[[true,true],[true,true],[true,true]]);
 eq('Prairie 8″ не влезает в 14 × 40: 2D sketch и DXF предупреждают, как Custom; по футам — строка без ставки, а не молча без Muntin',await t.p.evaluate(()=>{
  const w=DB.serviceRate.find(r=>r.id==='muntinSection'),box=[[0,0],[14,0],[14,40],[0,40]],go=(k,by)=>{if(by){w.countBy='length';w.unit='ft';}else{delete w.countBy;w.unit='pc';}touch();const l=smOrder(smDef(k,box),'double',d=>{d.muntin=shapeNormalizeMuntin({enabled:true,productId:'mb058_black',verticalBars:2,horizontalBars:2,fromEdge:'8'});});
   return [salesMuntinWarnings(soDraft).length,smRows(l,/^MUNTIN/).map(r=>r[0]).join()];};
  const out={custom:[go('custom'),go('custom',1)],sketch:[go('sketch'),go('sketch',1)],dxf:[go('dxf'),go('dxf',1)]};delete w.countBy;w.unit='pc';touch();return out;
 }),{custom:[[1,'Muntin sections'],[1,'Muntin does not fit']],sketch:[[1,'Muntin sections'],[1,'Muntin does not fit']],dxf:[[1,'Muntin sections'],[1,'Muntin does not fit']]});
 /* Владелец, 23.12.2026: загрузили DXF, добавили Muntin — решётка на чертеже, как у 2D sketch, и футы бара в счёте. */
 eq('Muntin на DXF — те же бары, футы, счёт и вес, что у Custom и 2D sketch; решётка на чертеже; у арки концы баров — в стекле',await t.p.evaluate(()=>{
  const w=DB.serviceRate.find(r=>r.id==='muntinSection'),cut=[[0,0],[48,0],[48,20],[24,40],[0,40]],arch=[[0,0],[48,0]].concat(Array.from({length:41},(_,i)=>[24+24*Math.cos(i/40*Math.PI),30+24*Math.sin(i/40*Math.PI)]));
  const on=d=>{d.muntin=shapeNormalizeMuntin({enabled:true,productId:'mb058_black',verticalBars:2,horizontalBars:1});};
  const go=k=>{const l=smOrder(smDef(k,cut),'double',on),s=salesShapeByRef(l.shapeRef),g=shapeMuntinGeoFor(s),q=[];
   for(const by of ['sections','length','bars']){if(by==='sections'){delete w.countBy;w.unit='pc';}else{w.countBy=by;w.unit=by==='length'?'ft':'pc';}touch();q.push(...smRows(l,/^MUNTIN/).map(r=>r.join(' ')));}
   delete w.countBy;w.unit='pc';touch();const kg=salesLineWeight(l,soDraft).rows.find(r=>/^Muntin · /.test(r.label));
   return JSON.stringify([q,g.geo.verticalSegments.concat(g.geo.horizontalSegments).map(x=>+x.cut.toFixed(3)),(salesLineDrawing(l,null,null,soDraft).html.match(/class='shape-muntin-bar'/g)||[]).length,kg.basis&&+kg.basis.toFixed(3)]);};
  const all=['custom','sketch','dxf'].map(go),l=smOrder(smDef('dxf',arch),'double',on),s=salesShapeByRef(l.shapeRef),P=s.source.preview.points,g=shapeMuntinGeoFor(s).geo;
  const ends=g.verticalSegments.flatMap(x=>[[x.x,x.y1+.01],[x.x,x.y2-.01]]).concat(g.horizontalSegments.flatMap(x=>[[x.x1+.01,x.y],[x.x2-.01,x.y]]));
  return {same:new Set(all).size,dxf:JSON.parse(all[2]),arch:[ends.length,ends.every(p=>fabPointInPoly(p,P))]};
 }),{same:1,dxf:[['Muntin sections 6','Muntin bar length 9.87','Muntin bars 3'],[39.125,32.378,46.879],3,3.007],arch:[6,true]});
 /* №12: станцию даёт карточка своей работы. */
 eq('станцию в карточке работы сменили — маршрут, отмена юнита и отчёт идут на неё: Sandblast Full и Pattern, backer, sealant, Hinge, Clamp, Patch и найденный на DXF Clamp; станции в карточке нет — общая (Sandblasting, Hinge)',await t.p.evaluate(()=>{
  const box=[[0,0],[60,0],[60,48],[0,48]],hw=type=>d=>{d.manufacturingItems=[{id:'H1',type,edge:'left',distance:10}];},door=[[0,0],[32,0],[32,78],[0,78],[0,70],[1.75,70],[1.75,67.5],[0,67.5]],
   cases={sandblastFull:['custom',box,smMark('sandblast')],sandblastPattern:['custom',box,smMark('sandblast',{coverage:'pattern'})],mirrorBacker:['custom',box,smMark('mirrorbacker')],mirrorSealant:['custom',box,smMark('mirrorsealant')],hinge:['custom',box,hw('hinge')],clamp:['custom',box,hw('clamp')],patch:['custom',box,hw('patch')],
    found:['dxf',door,d=>{d.foundWorks={[shapeFoundWorks(d)[0].key]:'clamp'};}]},out={};
  Object.keys(cases).forEach(k=>{const [kind,P,change]=cases[k],card=DB.serviceRate.find(w=>w.id===(k==='found'?'clamp':k)),was=card.station,l=smOrder(smDef(kind,P),'single',change),see=()=>{touch();const s=salesShapeByRef(l.shapeRef),row=salesLineChargeRows(l).find(r=>/^(MI|FEATURE)/.test(r.key)),st=salesPrintRoute(l,soDraft,s,ShapeModule.compute(s)).lites[0].stations.map(x=>x.code).filter(c=>!['CUT','ARRIS','HEAT'].includes(c)).join();return new Set([st,unitRowStation(row),repChargeStation(row)]).size===1?st:[st,unitRowStation(row),repChargeStation(row)].join('/');};
   const a=see();card.station='CNC';const b=see();card.station='';const c=see();card.station=was;touch();out[k]=[a,b,c].join(' ');});return out;
 }),{sandblastFull:'SAND CNC SAND',sandblastPattern:'SAND CNC SAND',mirrorBacker:'SAND CNC SAND',mirrorSealant:'SAND CNC SAND',hinge:'DRILL CNC ',clamp:'DRILL CNC DRILL',patch:'DRILL CNC DRILL',found:'DRILL CNC DRILL'});
 /* №11, 17: бумага цеха. */
 eq('обработка на части сторон: в маршруте, на стикере и в Work Order у DXF, 2D sketch и Custom — число сторон, а не seg1 и E:PV1; у прямоугольника — буквы; весь контур — без перечня. Ступенчатый юнит: вырез есть на стикере и меньшего стекла',await t.p.evaluate(()=>{
  const route=(k,all)=>{const l=smOrder(k==='rect'?Object.assign(newShapeDef('rectangle'),{w:'60',h:'48'}):smDef(k,[[0,0],[60,0],[60,30],[0,48]]),'single',d=>{const n=normalizeShapeDef(d),E=shapeIsDxfSource(n)?ShapeModule.dxfEdges(n):ShapeModule.compute(n).edges;d.edgeOps={};E.forEach((e,i)=>{d.edgeOps[e.id]=[{type:all||i%4===3?'Flat Polish':'Rough Arris'}];});}),s=salesShapeByRef(l.shapeRef);
    return salesPrintRoute(l,soDraft,s,ShapeModule.compute(s)).lites[0].stations.filter(x=>/ARRIS|POLISH/.test(x.code)).map(x=>x.items.join()).join(' > ');};
  const box=[[0,0],[60,0],[60,48],[0,48]],step=(def,edge)=>{const l=smOrder(def,'double',d=>{d.lites={'0':{inset:{[edge]:'1'},edgeOps:{},mirror:false}};}),s=salesLineGeometryShape(l);return salesEffectiveCuttingPlan(l,s,soDraft).lites.map(x=>stkShapeOf(x,s).polys.length);};
  const own=Object.assign(newShapeDef('rectangle'),{w:'60',h:'48',features:[{id:'C1',type:'cutout',x:'10',y:'20',width:'5',height:'5'}]});
  return {dxf:route('dxf'),sketch:route('sketch'),custom:route('custom'),rect:/^[A-D](, [A-D])+ · Rough Arris > [A-D] · Flat Polish$/.test(route('rect')),all:route('dxf',true),step:[step(smDef('dxf',box,[[[10,20],[15,20],[15,25],[10,25]]]),'seg1'),step(own,'A')]};
 }),{dxf:'3 sides · Rough Arris > 1 side · Flat Polish',sketch:'3 sides · Rough Arris > 1 side · Flat Polish',custom:'3 sides · Rough Arris > 1 side · Flat Polish',rect:true,all:'Flat Polish',step:[[1,1],[1,1]]});
 eq('готовый заказ отменили, вернули и проверили (Verify) — статус Ready, а не Verified; Recut заказа New ушёл в батч — номер в истории батчей сразу',await t.p.evaluate(()=>{
  oqReset();const id=oqOrder(oqCustomer({legalName:'Back Co'}));oqThrough(id,'batched');oqReady(id);const st=()=>salesRecord(id).status,out=[st()];salesSetRecordStatus(id,'cancelled');salesSetRecordStatus(id,'new',{restore:true});out.push(st());salesSetRecordStatus(id,'verified');out.push(st());
  /* Recut заказа New идёт в батч без Verify. */
  const b=oqOrder(oqCustomer({legalName:'New Co'})),o=()=>salesRecord(b);oqThrough(b,'batched');oqReady(b);salesSetRecordStatus(b,'cancelled');salesSetRecordStatus(b,'new',{restore:true});
  const r=recutCreate({orderId:b,where:'OFFICE',reasonId:ncrReasonsFor('OFFICE',{activeOnly:true})[0].id,lines:{[o().lines[0].id]:{on:true,qty:1,which:'unit'}}}),n=glassBatchAssign(glassBatchRows([o()]).filter(x=>!x.reason&&x.cut&&x.piece),{});
  return {out,recut:r.error||'',status:o().status,history:!!n&&o().batchHistory.includes(n.number)};
 }),{out:['ready','new','ready'],recut:'',status:'new',history:true});
 eq('shape-money: без ошибок страницы',t.errs,[]);await t.c.close();
};
