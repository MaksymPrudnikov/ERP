/* DXF из ERP — прямые и дуги, а не ломаная (владелец 10.12.2026: «если это радиус, то почему в нём столько точек? точка
   должна быть по началу радиуса и по концу, которые стыкуют прямые линии»; эталон — файл Smart glass: LINE, ARC, CIRCLE).
   Перед PR проверено 588 случаев (стенд ~/Documents/ERP_PLAN/вырез-dxf-10-12/стенд/); здесь — та же проверка на
   меньшем наборе и фигура владельца число в число. Файл читается так, как его прочтёт CAD: концы дуги — из центра, радиуса и
   углов файла. */
module.exports=async function({page,eq}){
 console.log('dxf arcs');const t=await page(undefined,{width:1500,height:900}),p=t.p;
 await p.evaluate(()=>{
  const TAU=2*Math.PI;
  /* Сущности файла: LINE, ARC, CIRCLE, POLYLINE (с точками VERTEX). */
  window.dxEnt=text=>{const L=text.split('\n'),E=[];let cur=null;
   for(let i=0;i+1<L.length;i+=2){const c=L[i],v=L[i+1];
    if(c==='0'){if(['LINE','ARC','CIRCLE','POLYLINE'].includes(v)){cur={t:v,g:{},layer:''};E.push(cur);}else if(v==='VERTEX'){cur={g:{}};E[E.length-1].v=(E[E.length-1].v||[]).concat([cur]);}else cur=null;continue;}
    if(cur){if(c==='8'&&cur.t)cur.layer=v;else cur.g[c]=+v;}}
   return E;};
  const ends=e=>e.t==='LINE'?[[e.g[10],e.g[20]],[e.g[11],e.g[21]]]:e.t==='ARC'?[e.g[50],e.g[51]].map(a=>[e.g[10]+e.g[40]*Math.cos(a*Math.PI/180),e.g[20]+e.g[40]*Math.sin(a*Math.PI/180)]):[];
  const len=e=>e.t==='LINE'?Math.hypot(e.g[11]-e.g[10],e.g[21]-e.g[20]):e.t==='CIRCLE'?TAU*e.g[40]:e.g[40]*(((((e.g[51]-e.g[50])*Math.PI/180)%TAU)+TAU)%TAU);
  const dist=(q,e)=>{if(e.t==='LINE'){const x0=e.g[10],y0=e.g[20],dx=e.g[11]-x0,dy=e.g[21]-y0,L2=dx*dx+dy*dy,k=L2?Math.max(0,Math.min(1,((q[0]-x0)*dx+(q[1]-y0)*dy)/L2)):0;return Math.hypot(q[0]-x0-k*dx,q[1]-y0-k*dy);}
   const off=Math.abs(Math.hypot(q[0]-e.g[10],q[1]-e.g[20])-e.g[40]);if(e.t==='CIRCLE')return off;
   const a=e.g[50]*Math.PI/180,sw=((e.g[51]-e.g[50])*Math.PI/180%TAU+TAU)%TAU,x=((Math.atan2(q[1]-e.g[20],q[0]-e.g[10])-a)%TAU+TAU)%TAU,m=(1/128)/e.g[40];
   return (x<=sw+m||x>=TAU-m)?off:Math.min(...ends(e).map(z=>Math.hypot(q[0]-z[0],q[1]-z[1])));};
  /* Петля в файле: замкнута ли в CAD (концы совпадают до 1e-8), все ли точки ERP на записанном (до 1/2048″), нет ли кусков
     меньше 1/256″; POLYLINE — сложить не удалось, точками как раньше. */
  window.dxLoop=(P,text)=>{const E=dxEnt(text);if(E.some(e=>e.t==='POLYLINE'))return {poly:true};
   const pts=E.flatMap(ends);let gap=0;pts.forEach((a,i)=>{let b=Infinity;pts.forEach((c,j)=>{if((i>>1)!==(j>>1))b=Math.min(b,Math.hypot(a[0]-c[0],a[1]-c[1]));});if(isFinite(b))gap=Math.max(gap,b);});
   return {gap,worst:Math.max(...P.map(q=>Math.min(...E.map(e=>dist(q,e))))),tiny:E.filter(e=>len(e)<1/256).length,n:E.length};};
  /* Все DXF одной фигуры (Finished, With cutouts, Cutting, проверочный) с петлями, как их записал shapeDxfContour. */
  const orig=shapeDxfContour;window.__dxRec=[];
  window.shapeDxfContour=function(P,layer,hints){const s=orig(P,layer,hints);window.__dxRec.push({P:(P||[]).map(q=>[+q[0],+q[1]]),layer,s});return s;};
  window.dxAll=()=>{const dx=shapeIsDxfSource(sDraft),r=dx?ShapeModule.dxfProductionResult(sDraft):shapeDraftResult();if(!r.valid)return {invalid:r.reason||String(r.errors)};
   __dxRec=[];const files={finished:ShapeModule.finishedDxf(r),cutting:ShapeModule.genericDxf(r),check:ShapeModule.checkDxf(r)};
   if((sDraft.manufacturingItems||[]).some(x=>x.cut)){const hw=shapeHwGlassCuts((r.cutting&&r.cutting.finishedPoints)||r.points,((r.featureGeometry||{}).cutouts||[]).map(x=>x.points));if(hw.error)return {refused:hw.error};files.withCuts=ShapeModule.finishedDxf(r,hw);}
   return {files,loops:__dxRec.slice()};};
  window.dxMk=(cut,o)=>{const it=shapeNormalizeManufacturingItem(Object.assign({id:'a'+Math.random().toString(36).slice(2,7),type:cut.type==='patch'?'patch':'clamp'},o));it.cut=shapeHwCutNormalize(cut);return it;};
  window.dxOpen=(type,mod)=>{cancelShapeEdit();tab='configurators';openShapeNew(type);sDraft.thickness='10';if(mod)mod(sDraft);sDraft=normalizeShapeDef(sDraft);};
 });
 /* Допуск внутренних точек (TIGHT, 0,000005″): при ослаблении в 100 раз почти круг становился CIRCLE, а тесты молчали
    (аудит 13.12.2026). Ровный многоугольник на 360 сторон — круг: прогиб 0,02 мм. */
 eq('почти круг (R 20 и R 20.0004 через точку) — не круг; ровный круг — CIRCLE R 20',await p.evaluate(()=>{
  const ring=d=>Array.from({length:360},(_,i)=>{const r=20+(i%2?d:0),a=i*Math.PI/180;return [20+r*Math.cos(a),20+r*Math.sin(a)];}),one=P=>{const f=shapeDxfFold(P,[]);return !!f&&f.length===1&&f[0].type==='circle'&&f[0].r;};
  return [one(ring(.0004)),one(ring(0))];
 }),[false,20]);
 /* Фигура владельца SO Line 1: 28 × 90, угол R 4, PH20 сверху слева, окно 14 × 10 R 3/16, слева у окна слот, справа паз с
    двумя отверстиями. Было 116 и 219 точек — стало 8 и 18 объектов, все радиусы точно. */
 eq('фигура владельца: With cutouts — снаружи 5 прямых и 3 дуги (R 4, R 3 5/32, R 2 5/32), окно с вырезами — 11 прямых и 7 дуг (R 3/16, R 3/8), отверстие патча — круг; ноль — угол стекла',await p.evaluate(()=>{
  const ph20={type:'patch',depth:1.4375,flat:2.6875,r1:3.15625,r2:2.15625,hole:.75,holeAlong:5.8125,holeIn:1.40625};
  dxOpen('rectangle',d=>{d.w='28';d.h='90';});const bl=shapeDraftGeometry().vertices.find(v=>Math.abs(v.x)<1e-9&&Math.abs(v.y)<1e-9);
  dxOpen('rectangle',d=>{d.w='28';d.h='90';d.features=[{id:'r1',type:'radius',vertexId:bl.id,radius:'4'},{id:'w1',type:'cutout',x:'8',y:'35',width:'14',height:'10',cornerRadius:'3/16'}];
   d.manufacturingItems=[dxMk(ph20,{edge:'top',distance:0}),dxMk({type:'slot',opening:1,hole:.75,toCentre:.875},{edge:'left',cutoutId:'w1',distance:5}),
    dxMk({type:'notch',corners:'holes',depth:1.9375,length:2.5,hole:.75,toCentre:1.6875,centres:2.25},{edge:'right',cutoutId:'w1',distance:5})];});
  const A=dxAll(),E=dxEnt(A.files.withCuts),of=L=>E.filter(e=>e.layer===L),cnt=L=>({line:of(L).filter(e=>e.t==='LINE').length,arc:of(L).filter(e=>e.t==='ARC').length,R:[...new Set(of(L).filter(e=>e.t==='ARC').map(e=>e.g[40]))].sort((a,b)=>a-b)});
  const loops=A.loops.filter(l=>A.files.withCuts.includes(l.s)).map(l=>dxLoop(l.P,l.s));
  return {outer:cnt('FINISHED_OUTER'),inner:cnt('CUTOUTS'),holes:of('HOLES').map(e=>[e.t,e.g[40]]),minX:Math.min(...of('FINISHED_OUTER').flatMap(e=>e.t==='LINE'?[e.g[10],e.g[11]]:[])),
   clean:loops.every(l=>!l.poly&&l.gap<1e-8&&l.worst<=1/2048&&!l.tiny),noPoints:!/POLYLINE/.test(A.files.withCuts)};
 }),{outer:{line:5,arc:3,R:[2.15625,3.15625,4]},inner:{line:11,arc:7,R:[0.1875,0.375]},holes:[['CIRCLE',0.375]],minX:0,clean:true,noPoints:true});
 /* План правок 15.12, A2 (заметки 88637, 88638): L 60 × 60 с выемкой 16 × 44 справа сверху. Радиус 1/2 на внутреннем угле
    (V4) раньше давал «Invalid Shape: concave corner fillets require a hardware/CNC template». Теперь строится, вместе с
    внешним (V5): обе дуги R 3 (F2 плана) — ARC в DXF, площадь та же (дуги равны и противоположны), петля чистая; R 10 внутри —
    предупреждение. */
 eq('A2: радиус во внутреннем угле L 60 × 60 — строится с внешним, в Finished DXF две дуги R 3, площадь та же; R 10 — предупреждение, не ошибка',await p.evaluate(()=>{
  const L=f=>dxOpen('custom',d=>{d.polygon=[[0,0],[60,0],[60,16],[44,16],[44,60],[0,60]].map((q,i)=>({id:'PV'+(i+1),x:String(q[0]),y:String(q[1])}));d.features=f;});
  L([]);const a0=shapeDraftResult().area;
  L([{id:'r1',type:'radius',vertexId:'PV4',radius:'3'},{id:'r2',type:'radius',vertexId:'PV3',radius:'3'}]);
  const r=shapeDraftResult(),A=dxAll(),E=dxEnt(A.files.finished).filter(e=>e.layer==='FINISHED_OUTER'),loops=A.loops.filter(l=>A.files.finished.includes(l.s)).map(l=>dxLoop(l.P,l.s));
  L([{id:'r1',type:'radius',vertexId:'PV4',radius:'10'}]);const big=shapeDraftResult();
  return {valid:r.valid,area:Math.abs(r.area-a0)<1e-3,arcs:E.filter(e=>e.t==='ARC').map(e=>e.g[40]),clean:loops.every(l=>!l.poly&&l.gap<1e-8&&l.worst<=1/2048&&!l.tiny),
   big:[big.valid,(big.warns||[]).some(w=>/inside radius is more than half/.test(w))]};
 }),{valid:true,area:true,arcs:[3,3],clean:true,big:[true,true]});
 /* Владелец 16.12.2026: «радиус который ломает фигуру нам не нужен, просто не давать его». */
 eq('A2: радиус, который ломает фигуру, не принимается — в поле прежнее число, окно с самым большим, который встаёт',await p.evaluate(()=>{
  dxOpen('custom',d=>{d.polygon=[[0,0],[60,0],[60,16],[44,16],[44,60],[0,60]].map((q,i)=>({id:'PV'+(i+1),x:String(q[0]),y:String(q[1])}));d.features=[{id:'r1',type:'radius',vertexId:'PV4',radius:'3'}];});
  const got=[],old=window.alert,R=()=>sDraft.features[0].radius;window.alert=m=>got.push(m);
  try{setShapeRadiusLive(0,'20');const live=R();setShapeRadius(0,'20');const typed=R();setShapeRadius(0,'10');return {live,typed,fits:R(),msg:got.join('|'),valid:shapeDraftResult().valid};}
  finally{window.alert=old;}
 }),{live:'3',typed:'3',fits:'10',msg:'R 20 does not fit corner PV4. The largest radius that fits is R 15 15/16.',valid:true});
 /* Стенд в малом: каждый вид фигуры (как есть, R 2 у всех вершин, окно R 1/2), каждый вид выреза в пяти местах, модели
    библиотеки CRL — все файлы. */
 eq('все виды фигур и вырезов, модели CRL: каждая петля DXF замкнута в CAD, точки ERP на прямых и дугах до 1/2048″, кусков меньше 1/256″ нет, «With cutouts» не отказывает; точками — только эллипс',await p.evaluate(()=>{
  const bad=[],poly=new Set();let loops=0,cases=0;
  const run=(id)=>{const A=dxAll();if(A.invalid)return;if(A.refused){bad.push(id+': '+A.refused);return;}cases++;
   A.loops.forEach(l=>{loops++;const c=dxLoop(l.P,l.s);if(c.poly){poly.add(id.replace(/\+.*/,''));return;}if(!(c.gap<1e-8&&c.worst<=1/2048&&!c.tiny))bad.push(id+' '+l.layer+' '+JSON.stringify(c));});};
  SHAPE_PRESETS.forEach(pr=>{
   dxOpen(pr.id);run(pr.id);const V=(shapeDraftGeometry().vertices||[]),g=shapeDraftGeometry(),b=fabEdgeBounds(g.points);
   if(V.length&&!['circle','ellipse','oval'].includes(pr.id)){dxOpen(pr.id,d=>{d.features=V.map((v,i)=>({id:'r'+i,type:'radius',vertexId:v.id,radius:'2'}));});run(pr.id+'+R2');}
   const w=(b.maxX-b.minX)/4,h=(b.maxY-b.minY)/4;dxOpen(pr.id,d=>{d.features=[{id:'w1',type:'cutout',x:String(+(b.minX+1.5*w).toFixed(3)),y:String(+(b.minY+1.5*h).toFixed(3)),width:String(+w.toFixed(3)),height:String(+h.toFixed(3)),cornerRadius:'1/2'}];});run(pr.id+'+win');});
  const CUTS=[{type:'notch',corners:'square',depth:1.5,length:3},{type:'notch',corners:'radius',depth:2,length:6,r:1.5},{type:'notch',corners:'holes',depth:1.9375,length:2.5,hole:.75,toCentre:1.6875,centres:2.25},
   {type:'corner',corners:'square',along:3,up:2},{type:'corner',corners:'radius',along:3,up:2,r:.5},{type:'corner',corners:'hole',along:3,up:2,hole:.5,over:.125},
   {type:'slot',opening:.5,hole:.75,toCentre:.875},{type:'slot',opening:1,hole:.75,toCentre:.875},{type:'slot',opening:1.5,hole:3,toCentre:2.5},
   {type:'holes',count:2,hole:.5,toCentre:1,centres:2},{type:'holes',count:1,hole:2,toCentre:.75},{type:'patch',depth:1.4375,flat:2.6875,r1:3.15625,r2:2.15625,hole:.75,holeAlong:5.8125,holeIn:1.40625}];
  CUTS.forEach((cut,k)=>{const corner=cut.type==='corner'||cut.type==='patch';
   dxOpen('rectangle',d=>{d.w='50';d.h='60';d.manufacturingItems=[dxMk(cut,{edge:'left',distance:corner?0:30})];});run('cut'+k+'-rect');
   dxOpen('rectangle',d=>{d.w='50';d.h='60';d.features=[{id:'w1',type:'cutout',x:'15',y:'20',width:'20',height:'20',cornerRadius:'1/2'}];d.manufacturingItems=[dxMk(cut,{edge:'right',cutoutId:'w1',distance:corner?0:10})];});run('cut'+k+'-win');
   dxOpen('rectangle',d=>{d.w='50';d.h='60';});const V=shapeDraftGeometry().vertices;
   dxOpen('rectangle',d=>{d.w='50';d.h='60';d.features=V.map((v,i)=>({id:'r'+i,type:'radius',vertexId:v.id,radius:'2'}));d.manufacturingItems=[dxMk(cut,{edge:'left',distance:corner?0:1.5})];});run('cut'+k+'-cornerR');
   dxOpen('circle',d=>{d.manufacturingItems=[dxMk(cut,{edge:'top',distance:12})];});run('cut'+k+'-circle');
   dxOpen('raked',d=>{d.manufacturingItems=[dxMk(cut,{edge:'top',distance:corner?0:15})];});run('cut'+k+'-raked');});
  DB.hardwareModel.filter(m=>m.cutout).forEach(m=>{const corner=m.cutout.type==='corner'||m.cutout.type==='patch';
   dxOpen('rectangle',d=>{d.w='50';d.h='60';d.features=[{id:'w1',type:'cutout',x:'15',y:'20',width:'20',height:'20',cornerRadius:'3/16'}];d.manufacturingItems=[dxMk(m.cutout,{edge:'left',distance:corner?0:30}),dxMk(m.cutout,{edge:'right',cutoutId:'w1',distance:corner?0:10})];});run('lib-'+m.id);});
  return {many:cases>=120&&loops>=700,bad,poly:[...poly].sort()};
 }),{many:true,bad:[],poly:['ellipse']});
 eq('DXF и 2D sketch: дуга bulge R 20 и углы R 5 из ARC — числа точно, грубая ломаная клиента — прямыми, круг — CIRCLE, сплайн и эллипс — точками; ERP читает свой файл обратно тем же контуром',await p.evaluate(()=>{
  const g=(...kv)=>{let s='';for(let i=0;i<kv.length;i+=2)s+=kv[i]+'\n'+kv[i+1]+'\n';return s;},doc=e=>g(0,'SECTION',2,'HEADER',9,'$INSUNITS',70,1,0,'ENDSEC',0,'SECTION',2,'ENTITIES')+e+g(0,'ENDSEC',0,'EOF'),
   lw=V=>g(0,'LWPOLYLINE',8,'0',90,V.length,70,1)+V.map(v=>g(10,v[0],20,v[1])+(v[2]?g(42,v[2]):'')).join(''),q8=Math.tan(Math.PI/8);
  const shape=text=>{const r=shapeParseFusionDxf(text),d=newShapeDef('rectangle');d.id='dx-'+Math.random().toString(36).slice(2,8);d.thickness='10';d.source={kind:'dxf',fileName:'t.dxf',fileSize:text.length,uploadedAt:'2026-12-10T12:00:00.000Z',note:'',preview:r.preview};return normalizeShapeDef(d);};
  const files={arch:doc(lw([[0,0],[40,0],[40,10,q8],[20,30,q8],[0,10]])),
   arcs:doc(g(0,'LINE',8,'0',10,5,20,0,11,35,21,0)+g(0,'ARC',8,'0',10,35,20,5,40,5,50,270,51,360)+g(0,'LINE',8,'0',10,40,20,5,11,40,21,25)+g(0,'ARC',8,'0',10,35,20,25,40,5,50,0,51,90)+g(0,'LINE',8,'0',10,35,20,30,11,5,21,30)+g(0,'ARC',8,'0',10,5,20,25,40,5,50,90,51,180)+g(0,'LINE',8,'0',10,0,20,25,11,0,21,5)+g(0,'ARC',8,'0',10,5,20,5,40,5,50,180,51,270)),
   coarse:doc(lw([[0,0],[40,0]].concat(Array.from({length:11},(_,i)=>[20+20*Math.cos((i+1)*Math.PI/12),20*Math.sin((i+1)*Math.PI/12)])))),
   circle:doc(g(0,'CIRCLE',8,'0',10,12,20,12,40,12)),ellipse:doc(g(0,'ELLIPSE',8,'0',10,24,20,12,11,24,21,0,40,0.5,41,0,42,Math.PI*2)),
   spline:doc(g(0,'SPLINE',8,'0',70,8,71,3,72,8,73,4,40,0,40,0,40,0,40,0,40,1,40,1,40,1,40,1,10,0,20,0,10,0,20,20,10,40,20,20,10,40,20,0)+g(0,'LINE',8,'0',10,0,20,0,11,40,21,0))};
  const out={};Object.keys(files).forEach(k=>{cancelShapeEdit();tab='configurators';openShapeNew('rectangle');sDraft=shape(files[k]);const E=dxEnt(ShapeModule.finishedDxf(ShapeModule.dxfProductionResult(sDraft)));
   out[k]=E.some(e=>e.t==='POLYLINE')?'points':E.map(e=>e.t[0]).sort().join('')+' '+[...new Set(E.filter(e=>e.t!=='LINE').map(e=>e.g[40]))].join(',');});
  cancelShapeEdit();tab='configurators';openShapeNew('rectangle');sDraft=shape(files.arcs);const back=shapeParseFusionDxf(ShapeModule.finishedDxf(ShapeModule.dxfProductionResult(sDraft)));
  out.back=back.ok?[back.preview.width16/16,back.preview.height16/16,back.preview.segments.map(s=>s.kind[0]).sort().join('')]:back.error;
  return out;
 }),{arch:'ALLL 20',arcs:'AAAALLLL 5',coarse:'LLLLLLLLLLLLL ',circle:'C 12',ellipse:'points',spline:'points',back:[40,30,'aaaallll']});
 eq('ERP сам: слот на скошенной кромке — «With cutouts» собирается (было «could not be joined»); окно R 3/16 — стороны ровно прямые; свой вырез — точки до 0,000001″, дуга R 1 1/2 узнаётся; овал — ноль по краю дуги, центр 18; круг 48 × 48 — один CIRCLE (было 993 линии)',await p.evaluate(()=>{
  dxOpen('raked',d=>{d.manufacturingItems=[dxMk({type:'slot',opening:1,hole:.75,toCentre:.875},{edge:'top',distance:15})];});const raked=dxAll();
  const W=shapeRoundedRectPoints(8,35,14,10,.1875),side=W.filter(q=>Math.abs(q[0]-8)<1e-3&&q[1]>35.18&&q[1]<44.82);
  const own={type:'own',pts:[[0,0],[3,0]].concat(Array.from({length:89},(_,i)=>[1.5+1.5*Math.cos((i+1)*Math.PI/90),1.5*Math.sin((i+1)*Math.PI/90)]))};
  const keep=shapeHwCutNormalize(own).pts[5],exact=own.pts[5];
  dxOpen('rectangle',d=>{d.w='50';d.h='60';d.manufacturingItems=[dxMk(own,{edge:'left',distance:30})];});const E=dxEnt(dxAll().files.withCuts);
  dxOpen('oval');const O=dxEnt(ShapeModule.finishedDxf(shapeDraftResult()));
  /* Владелец 10.12: круг 48 × 48 на старой выгрузке — 993 линии. Теперь — один CIRCLE во всех файлах. */
  dxOpen('circle',d=>{d.w='48';d.h='48';});const cr=shapeDraftResult(),kinds=t=>dxEnt(t).map(e=>e.t+(e.t==='CIRCLE'?' '+e.g[40]:'')).join(' ');
  const circle48={finished:kinds(ShapeModule.finishedDxf(cr)),cutting:dxEnt(ShapeModule.genericDxf(cr)).map(e=>e.t).join(' '),check:dxEnt(ShapeModule.checkDxf(cr)).filter(e=>e.layer!=='SAFETY_BORDER').map(e=>e.t).join(' ')};
  return {raked:raked.refused||'ok',side:[side.length>=2,side.every(q=>q[0]===8)],ownKeep:Math.hypot(keep[0]-exact[0],keep[1]-exact[1])<1e-6,ownArc:E.filter(e=>e.t==='ARC').map(e=>e.g[40]),
   oval:O.filter(e=>e.t==='ARC').map(e=>e.g[10]).sort((a,b)=>a-b),circle48};
 }),{raked:'ok',side:[true,true],ownKeep:true,ownArc:[1.5],oval:[18,30],circle48:{finished:'CIRCLE 24',cutting:'CIRCLE',check:'CIRCLE CIRCLE'}});

 /* Доделка 10.12 (владелец 17.12.2026: «радиусы должны быть не линиями а арчами»): скругление угла фигуры — одна ARC его
    числами при любом R (было: R 1/2 — 8 прямых, R 1 — 16, точки скругления редкие для сборщика дуг). Рез не меняется:
    контур с припуском — не окружность скругления, его файл пишется как раньше. */
 eq('скругления углов R 1/16, R 1/2, R 1, R 1 1/4: в Finished и проверочном — 4 прямые и 4 дуги ровно этих радиусов, петля чистая; файл реза — как раньше (R 1/16 и R 1 1/4 дугой, R 1/2 и R 1 прямыми)',await p.evaluate(()=>{
  dxOpen('rectangle',d=>{d.w='50';d.h='60';});const V=shapeDraftGeometry().vertices,R=['1/16','1/2','1','1 1/4'];
  dxOpen('rectangle',d=>{d.w='50';d.h='60';d.features=V.map((v,i)=>({id:'r'+i,type:'radius',vertexId:v.id,radius:R[i]}));});
  const A=dxAll(),fin=dxEnt(A.files.finished),chk=dxEnt(A.files.check).filter(e=>e.layer==='FINISHED_OUTER'),cut=dxEnt(A.files.cutting);
  const kind=E=>({line:E.filter(e=>e.t==='LINE').length,arc:E.filter(e=>e.t==='ARC').map(e=>e.g[40]).sort((a,b)=>a-b)});
  const loop=A.loops.find(l=>l.layer==='FINISHED_OUTER'),c=dxLoop(loop.P,loop.s);
  return {fin:kind(fin),chk:kind(chk),clean:!c.poly&&c.gap<1e-8&&c.worst<=1/2048&&!c.tiny,cutArcs:kind(cut).arc};
 }),{fin:{line:4,arc:[0.0625,0.5,1,1.25]},chk:{line:4,arc:[0.0625,0.5,1,1.25]},clean:true,cutArcs:[0.0625,1.25]});

};
