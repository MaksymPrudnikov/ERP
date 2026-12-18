/* Скос на чертеже цеха (владелец, 02–03.12.2026: «на производственном чертеже
   не вижу скоса»; «мне нравится, что появились скосы и их видно»; «люди
   измеряют от точки»; «чтобы я решал, когда нужно видеть углы»; «снаружи, как у
   Smart-Shape, в конце скоса»; «число затмило линию — чего быть не должно»). Фигура —
   дверь владельца с фото: 32 7/16 × 85 3/16, уходы 1/16, 1/4 и 1/8. */
module.exports=async function({page,eq}){
 console.log('drawing-slope');
 const t=await page(undefined,{width:1500,height:1100});await require('./optimization-fixture')(t.p);
 const run=fn=>t.p.evaluate(fn).catch(e=>({error:String(e.message).split('\n')[0]}));
 await run(()=>{
  window.slDoor=[['0','1/8'],['0','85 1/8'],['27 1/8','85 3/16'],['27 3/8','41 7/16'],['32 7/16','41 7/16'],['32 7/16','0']];
  window.slOpen=(type,set)=>{tab='configurators';openShapeNew(type);sDraft.manufacturingItems=[];set&&set(sDraft);sDraft=normalizeShapeDef(sDraft);sView='production';render();return ShapeModule.compute(sDraft);};
  window.slCustom=pts=>s=>{s.polygon=pts.map((p,i)=>({id:'PV'+(i+1),x:String(p[0]),y:String(p[1])}));};
  window.slMark=o=>shapeNormalizeManufacturingItem(Object.assign({id:shapeNewEntityId('mi-'),type:'clamp',note:''},o));
  window.slSvg=s=>{const d=document.createElement('div');d.innerHTML=s;return d;};
  window.slPrint=(r,x)=>slSvg(shapeDrawnProductionSvg(r||shapeDraftResult(),false,Object.assign({sheet:true},x||{})));
  window.slNums=d=>[...d.querySelectorAll('text')].map(x=>x.textContent.trim()).filter(x=>/^\(?\d/.test(x));
  /* Расстояние от точки до нарисованного контура, точки листа. */
  window.slToEdge=(T,x,y)=>{const Q=T.P.map(p=>shapeAt(T,p));let best=1e9;Q.forEach((a,i)=>{const b=Q[(i+1)%Q.length],dx=b[0]-a[0],dy=b[1]-a[1],u=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1)));best=Math.min(best,Math.hypot(x-a[0]-dx*u,y-a[1]-dy*u));});return best;};
  window.slMarks=d=>[...d.querySelectorAll('.shape-mi-marker:not(.hole) > g[transform^="translate"]')].map(g=>g.getAttribute('transform').match(/translate\(([-\d.e]+) ([-\d.e]+)\)/).slice(1).map(Number));
 });

 eq('дверь 32 7/16 × 85 3/16: скос виден, размеры прямо, уходы подписаны, углов и NOT TO SCALE нет; рез, площадь и отпечаток — по настоящим точкам',await run(()=>{
  const r=slOpen('custom',slCustom(slDoor)),T=shapeDrawnPreviewTransform(shapeDraftResult()),d=slPrint(),Q=T.P.map(p=>shapeAt(T,p));
  const inchTilt=(i,k)=>Math.abs(Q[i][k]-Q[(i+1)%Q.length][k])/T.sc,round=v=>Math.round(v*100)/100;
  return {tilt:[[1,1],[2,0],[5,1],[0,0]].map(x=>round(inchTilt(x[0],x[1]))),nums:slNums(d).sort(),
   outs:[...d.querySelectorAll('.shape-slope-out text')].map(x=>x.textContent),lines:d.querySelectorAll('.shape-slope-ref').length,
   angles:d.querySelectorAll('.shape-right-angle,.shape-angle-arc,.shape-metric-angle,.shape-angle-spot').length,scale:/to scale/i.test(d.textContent),
   size:[r.width,r.height],frame:[T.W,T.H],cut:[r.cutting.width,Math.round(r.cutting.height*1000)/1000,Math.round(r.area*1000)/1000,r.fingerprint]};
 }),{/* у каждого скоса свой зазор под число (14.12.2026) */tilt:[3.35,4.99,3.3,0],nums:['1/16','1/4','1/8','27 1/8','32 7/16','41 7/16','43 3/4','5 1/16','85','85 3/16'].sort(),outs:['1/16','1/4','1/8'],lines:3,
  angles:0,scale:false,size:[32.4375,85.1875],frame:[32.4375,85.1875],/* Вырез в углу режется прямоугольником: верх с уклоном идёт до угла, рез выше стекла на 0.012″ (14.12.2026). */
  cut:[32.4375,85.188,2533.441,'shp-dce51005']});

 /* Владелец, 04.12.2026: «скосы как будто уменьшил… размеры скосов должны быть между солид и доттед линией». */
 eq('число ухода — между стеклом и пунктиром, у отвесной стены и у ровной; скос не уже, чем у Smart-Shape',await run(()=>{
  const gap=(type,set)=>{slOpen(type,set);const T=shapeDrawnPreviewTransform(shapeDraftResult()),Q=T.P.map(p=>shapeAt(T,p));
   return (T.outs||[]).map(o=>{const far=Q.reduce((m,q)=>Math.hypot(q[0]-o.corner[0],q[1]-o.corner[1])<Math.hypot(m[0]-o.corner[0],m[1]-o.corner[1])?q:m,Q[0]),c=[o.box.x+o.box.w/2,o.box.y+o.box.h/2];
    return [o.text,fabPointInPoly(c,[o.a,o.corner,far]),Math.round(Math.hypot(far[0]-o.corner[0],far[1]-o.corner[1]))>=20];});};
  return {door:gap('custom',slCustom(slDoor)),tall:gap('custom',slCustom([[0,0],[36,0],['36 1/16',80],[0,80]]))};
 }),{door:[['1/16',true,true],['1/4',true,true],['1/8',true,true]],tall:[['1/16',true,true]]});

 /* Владелец, 14.12.2026: «почему все скосы вне скоса, а за ним» — у Smart была своя формула, соседние скосы росли одним коэффициентом. */
 eq('число ухода между стеклом и пунктиром у всех фигур одинаково: Smart (и с выносом, и с коленом), два скоса подряд, стена у короткой полки; дюймы и мм; цепочка Smart — у углов рисунка',await run(()=>{
  const see=(type,set,mm)=>{const r=slOpen(type,set);sMetricDetail=!!mm;const T=shapeDrawnPreviewTransform(r),P=r.points,Q=P.map(p=>shapeAt(T,p));sMetricDetail=false;
   return (T.outs||[]).map(o=>{const i=P.findIndex(q=>Math.hypot(q[0]-o.p[0],q[1]-o.p[1])<1e-6),k=o.axis==='v'?0:1,a=Q[i],b=Q[(i+1)%Q.length],far=Math.abs(a[k]-o.corner[k])>Math.abs(b[k]-o.corner[k])?a:b,c=[o.box.x+o.box.w/2,o.box.y+o.box.h/2];return (fabPointInPoly(c,[o.a,o.corner,far])?'':'за: ')+o.text.replace('-',' ');}).sort().join(', ');};
  const smart=o=>s=>{s.w='34';s.h='78';s.smart=ssNormalize(Object.assign({elbowsOn:false},o));},all=smart({A:{out:'3/8',dir:'left'},B:{out:'1/16',dir:'up'},C:{len:'78 5/16',out:'1/8',dir:'right'}}),elbow=smart({elbowsOn:true,C:{len:'78 1/4',elbow:{to:'0',elbowLen:'35',past:'1/2',mode:'m1'}}});
  const two=slCustom([['0','0'],['0','85'],['27','85 1/8'],['60','85 3/8'],['60','0']]),shelf=slCustom([['0','0'],['0','85'],['32 7/16','85'],['32 7/16','43 1/2'],['27 3/8','43 1/2'],['27 1/8','0']]);
  const r=slOpen('smart',elbow),d=new DOMParser().parseFromString(shapeSheetSvg(r,false),'image/svg+xml'),T=shapeDrawnPreviewTransform(r),V=r.points.map(p=>shapeAt(T,p)),knee=V.find((q,i)=>Math.abs(r.points[i][1]-35)<.01),ticks=[...d.querySelectorAll('line[marker-start]')].filter(l=>Math.abs(l.getAttribute('x1')-l.getAttribute('x2'))<.01).flatMap(l=>[+l.getAttribute('y1'),+l.getAttribute('y2')]);
  return {smart:see('smart',all),elbow:see('smart',elbow),two:see('custom',two),shelf:see('custom',shelf),mm:[see('smart',all,true),see('custom',two,true)],knee:ticks.some(y=>Math.abs(y-knee[1])<1)};
 }),{smart:'1/16, 1/8, 3/8, 3/8',elbow:'1/2, 1/4',two:'1/4, 1/8',shelf:'1/4',mm:['1.59, 3.18, 9.52, 9.52','3.18, 6.35'],knee:true});

 eq('прямая фигура не меняется: рамка без отображения, уходов нет; большой наклон (Raked 72 / 36) и вырез — в масштабе; овал и круг — как были',await run(()=>{
  const at=(type,set)=>{slOpen(type,set);const T=shapeDrawnPreviewTransform(shapeDraftResult());return [!!T.at,(T.outs||[]).length];};
  return {rect:at('rectangle'),notch:at('notch-left'),raked:at('raked',s=>{s.w='48';s.h='72';s.params.shortHeight='36';}),circle:at('circle'),oval:at('oval'),step:at('custom',slCustom([[0,0],[0,40],[20,40],[20,20],[30,20],[30,0]]))};
 }),{rect:[false,0],notch:[false,0],raked:[false,0],circle:[false,0],oval:[false,0],step:[false,0]});

 eq('у Raked и Parallelogram скос виден, уход подписан один раз, у угла, как у остальных; размеры — настоящие',await run(()=>{
  const see=(type,set)=>{slOpen(type,set);const T=shapeDrawnPreviewTransform(shapeDraftResult()),d=slPrint();return [!!T.at,d.querySelectorAll('.shape-slope-out').length,[...new Set(slNums(d))].sort()];};
  return {raked:see('raked',s=>{s.w='48';s.h='72';s.params.shortHeight='71 1/2';}),para:see('parallelogram',s=>{s.w='40';s.h='60';s.params.measureMode='height-oos';s.params.outOfSquare='1/4';})};
 }),{raked:[true,1,['1/2','48','71 1/2','72']],para:[true,2,['1/4','40','40 1/4','60']]});

 eq('клемы и петли стоят на нарисованной кромке у Custom, Smart-Shape, Raked и DXF; размер клемы прямо от угла — и у DXF; отверстие — внутри стекла',await run(()=>{
  const far=T=>{const d=slPrint(null,null);return slMarks(d).map(p=>slToEdge(T,p[0],p[1])<.2);};
  const out={};
  slOpen('custom',s=>{slCustom(slDoor)(s);s.manufacturingItems=[slMark({edge:'top',distance:3}),slMark({edge:'bottom',distance:3}),slMark({edge:'right',distance:20}),slMark({type:'hinge',edge:'left',distance:40})];s.manufacturingItems.push(slMark({type:'hole',x:24,y:60,diameter:'3/4'}));});
  let T=shapeDrawnPreviewTransform(shapeDraftResult());out.custom=far(T);const h=shapeAt(T,[24,60]);out.hole=fabPointInPoly(h,T.P.map(p=>shapeAt(T,p)));
  const dim=slNums(slPrint());out.three=dim.filter(x=>x==='3').length;
  slOpen('smart',s=>{s.w='37 5/8';s.h='82 9/16';s.smart=ssNormalize({elbowsOn:false,A:{out:'1/4',dir:'right'},C:{len:'82 11/16'},B:{out:'1/8',dir:'down'}});s.manufacturingItems=[slMark({edge:'top',distance:3}),slMark({edge:'bottom',distance:3}),slMark({type:'hinge',edge:'left',distance:40})];});
  T=shapeDrawnPreviewTransform(shapeDraftResult());out.smart=far(T);out.smartOuts=(T.outs||[]).length;
  slOpen('raked',s=>{s.w='48';s.h='72';s.params.shortHeight='71 1/2';s.manufacturingItems=[slMark({edge:'top',distance:30})];});
  T=shapeDrawnPreviewTransform(shapeDraftResult());out.raked=far(T);
  const g=(...kv)=>{let s='';for(let i=0;i<kv.length;i+=2)s+=kv[i]+'\n'+kv[i+1]+'\n';return s;},pts=slDoor.map(p=>p.map(inch));
  const text=g(0,'SECTION',2,'HEADER',9,'$INSUNITS',70,1,0,'ENDSEC')+g(0,'SECTION',2,'ENTITIES')+g(0,'LWPOLYLINE',8,'0',90,pts.length,70,1)+pts.map(p=>g(10,p[0],20,p[1])).join('')+g(0,'ENDSEC',0,'EOF');
  window.slDxf=()=>{const r=shapeParseFusionDxf(text);tab='configurators';openShapeNew('rectangle');sDraft.thickness='6';sDraft.source={kind:'dxf',fileName:'d.dxf',fileSize:2400,uploadedAt:'2026-12-03T12:00:00.000Z',note:'',preview:r.preview};sDraft.w=frac64(r.preview.width16/16);sDraft.h=frac64(r.preview.height16/16);sDraft.manufacturingItems=[];sView='production';};
  slDxf();sDraft.manufacturingItems=ShapeModule.dxfEdges(sDraft).map(e=>slMark({edgeId:e.id,distance:2}));render();
  T=shapeProdDxfTransform();const d=slSvg(shapeProdDxfDrawingSvg(false,true));
  out.dxf=slMarks(d).map(p=>slToEdge(T,p[0],p[1])<.2);out.dxfNums=[...new Set(slNums(d))].sort();
  return out;
 }),{custom:[true,true,true,true],hole:true,three:2,smart:[true,true,true],smartOuts:2,raked:[true],dxf:[true,true,true,true,true,true],
  dxfNums:['1/16','1/4','1/8','2','27 1/8','32 7/16','41 7/16','43 3/4','5 1/16','85','85 3/16'].sort()});

 eq('клик по нарисованной кромке ставит клему ровно туда; любая точка стекла: на чертёж и обратно — та же',await run(()=>{
  slOpen('custom',slCustom(slDoor));const T=shapeDrawnPreviewTransform(shapeDraftResult());let worst=0,n=0;
  for(let x=1;x<32;x+=1.7)for(let y=1;y<85;y+=2.3){if(!fabPointInPoly([x,y],T.P))continue;n++;const p=shapeInv(T,shapeAt(T,[x,y]));worst=Math.max(worst,Math.hypot(p[0]-x,p[1]-y));}
  sManufacturingPlace={type:'clamp'};render();
  const svg=document.querySelector('#shapeLivePreview svg'),q=svg.createSVGPoint(),a=shapeAt(T,[16.21875,.0625]);q.x=a[0];q.y=a[1];const s=q.matrixTransform(svg.getScreenCTM());
  svg.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:s.x,clientY:s.y}));
  const it=sDraft.manufacturingItems[0]||{};
  return {n:n>400,worst:worst<1/64,edge:it.edge,near:Math.abs(it.distance-16.21875)<=1/8};
 }),{n:true,worst:true,edge:'bottom',near:true});

 eq('углы в дюймах — по выбору: сами не стоят; кружок ∠ у вершины включает, печать видит; Hide убирает совсем, в «Hidden» не висит; Save и чтение хранят; у прямоугольника нет; в мм — так же, по выбору (08.12.2026)',await run(()=>{
  slOpen('custom',slCustom(slDoor));const spots=()=>[...document.querySelectorAll('#shapeLivePreview .shape-angle-spot')];
  const first=[spots().length,slPrint().querySelectorAll('.shape-angle-spot,.shape-angle-arc,.shape-right-angle').length];
  spots()[3].dispatchEvent(new MouseEvent('click',{bubbles:true}));spots()[3].dispatchEvent(new MouseEvent('click',{bubbles:true}));
  const on=slPrint(),shown=[on.querySelectorAll('.shape-angle-arc').length,on.querySelectorAll('.shape-right-angle').length,on.querySelector('.shape-angle-label').textContent];
  const kept=JSON.stringify(normalizeShapeDef(JSON.parse(JSON.stringify(sDraft))).drawingLayout);
  shapeLayoutSet('angle:PV4',8,0);shapeLayoutReset('angle:PV4');const stays=sDraft.drawingLayout['angle:PV4'];
  shapeLayoutHide('angle:PV4');shapeLayoutHide('angle:PV5');render();
  const off=[JSON.stringify(sDraft.drawingLayout),slPrint().querySelectorAll('.shape-angle-arc,.shape-right-angle').length,spots().length,/Hidden/.test((document.querySelector('.shape-hidden-layout')||{}).textContent||'')];
  setShapeMetricDetail(true);const mm=[...document.querySelectorAll('#shapeLivePreview .shape-metric-angle')].length,mmSpots=spots().length;setShapeMetricDetail(false);
  slOpen('rectangle');const rect=spots().length;
  slDxf();render();const dxf=[spots().length,document.querySelectorAll('#shapeLivePreview .shape-angle-arc').length];spots()[0].dispatchEvent(new MouseEvent('click',{bubbles:true}));
  return {first,shown,kept,stays,off,mm,mmSpots,rect,dxf,dxfOn:slSvg(shapeProdDxfDrawingSvg(false,true)).querySelectorAll('.shape-angle-arc').length};
 }),{first:[6,0],shown:[1,1,'269.67°'],kept:'{"angle:PV4":{"show":true},"angle:PV5":{"show":true}}',stays:{show:true},off:['{}',0,6,false],mm:0,mmSpots:6,rect:0,dxf:[6,0],dxfOn:1});

 /* План правок 15.12, B3 (заметки 88666, 88667): у острого угла 50.80° внутри место заняли размеры отверстия — число уходило
    за размеры с длинной выноской. Теперь — рядом снаружи, за вершиной. */
 eq('B3: острый угол занят размерами отверстия — 50.80° рядом с вершиной, а не за размерами',await run(()=>{
  slOpen('custom',s=>{slCustom([[0,0],[60,48.9375],[60,96.9375],[0,48]])(s);s.manufacturingItems=[slMark({type:'hole',x:7.25,y:14.25,diameter:'1'})];s.drawingLayout={'angle:PV1':{show:true}};});
  const r=shapeDraftResult(),d=slPrint(r),T=shapeDrawnPreviewTransform(r),v=T.P.map(p=>shapeAt(T,p)).reduce((a,q)=>q[1]>a[1]?q:a),t=d.querySelector('.shape-angle-label text');
  return [t.textContent,Math.hypot(+t.getAttribute('x')-v[0],+t.getAttribute('y')-5-v[1])<45];
 }),['50.80°',true]);

 eq('подпись ухода двигается (с тонкой выноской), скрывается и возвращается, как любая; в мм — свой ключ; размер почти ровной кромки в мм прямо, а длина вдоль скоса — рядом, если её сотые другие',await run(()=>{
  slOpen('custom',slCustom(slDoor));const key='out:E:PV3',outs=()=>[...slPrint().querySelectorAll('.shape-slope-out text')].map(x=>x.textContent);
  const leads=()=>slPrint().querySelectorAll('.shape-layout-leader').length,lead=[leads()];
  shapeLayoutSet(key,40,0);lead.push(leads());const moved=/translate\(40 0\)/.test(slPrint().querySelector('[data-layout-key="'+key+'"]').getAttribute('transform'));
  shapeLayoutHide(key);const hid=outs();shapeLayoutShow(key);const back=outs();
  setShapeMetricDetail(true);const mm=slPrint(),diag=d=>[...d.querySelectorAll('.shape-metric-diagonal')].map(x=>x.textContent).sort(),r={lead,moved,hid,back,mm:[...mm.querySelectorAll('.shape-slope-out text')].map(x=>x.textContent),width:/823\.91/.test(mm.textContent),diag:diag(mm)};
  slOpen('raked',s=>{s.w='48';s.h='72 1/8';s.params.shortHeight='72';});r.same=diag(slPrint()).length;setShapeMetricDetail(false);slOpen('custom',slCustom(slDoor));r.inch=diag(slPrint()).length;return r;
 }),{lead:[0,1],moved:true,hid:['1/16','1/8'],back:['1/16','1/4','1/8'],mm:['1.59','6.35','3.18'],width:true,diag:['(1111.27)','(688.98)','(823.92)'],same:0,inch:0});

 eq('скруглённый угол: уход — от вершины до вершины; вырез и штамп едут с кромкой, вырез не перекошен; наклон — в ту же сторону, что в изделии',await run(()=>{
  slOpen('custom',s=>{slCustom([[0,0],['1/4','40'],['60','39 3/4'],['59 3/4','0']])(s);s.features=[{id:'r1',type:'radius',vertexId:'PV2',radius:'6'},{id:'c1',type:'cutout',x:'40',y:'10',width:'12',height:'8'},{id:'st',type:'stamp',x:'50',y:'4'}];});
  const T=shapeDrawnPreviewTransform(shapeDraftResult()),d=slPrint(),path=[...d.querySelectorAll('path.shape-feature')][0].getAttribute('d').match(/-?[\d.]+/g).map(Number);
  const xs=path.filter((v,i)=>i%2===0),ys=path.filter((v,i)=>i%2),w=Math.max(...xs)-Math.min(...xs),h=Math.max(...ys)-Math.min(...ys),sq=new Set(xs.map(v=>v.toFixed(2))).size+'×'+new Set(ys.map(v=>v.toFixed(2))).size;
  const tri=[0,1].map(k=>Math.sign(shapeAt(T,[59.75,0])[0]-shapeAt(T,[60,39.75])[0]));
  return {outs:[...d.querySelectorAll('.shape-slope-out text')].map(x=>x.textContent),size:[Math.round(w/T.sc*100)/100,Math.round(h/T.sc*100)/100],sq,lean:tri[0]};
 }),{outs:['1/4','1/4','1/4'],size:[12,8],sq:'2×2',lean:-1});

 eq('отвес и уровень — снаружи стекла, число — у конца скоса, без стрелки и не на линиях и других числах: Custom в дюймах и мм, Smart-Shape, вырез',await run(()=>{
  const see=()=>{const T=shapeDrawnPreviewTransform(shapeDraftResult()),Q=T.P.map(p=>shapeAt(T,p)),d=slPrint();
   return {outs:T.outs.length,
    out:T.outs.every(o=>[.15,.5,.85].every(u=>!fabPointInPoly([o.a[0]+(o.corner[0]-o.a[0])*u,o.a[1]+(o.corner[1]-o.a[1])*u],Q))),
    end:T.outs.every(o=>Math.hypot(o.cx-o.corner[0],o.cy-o.corner[1])<(T.metric?80:48)),
    clear:T.outs.every(o=>!T.lines.some(l=>shapeSlopeSegHit(l.p,l.q,o.box))&&!T.blocks.some(b=>b.x!==o.box.x&&shapeSlopeBoxHit(o.box,b,0))),
    arrow:d.querySelectorAll('.shape-slope-out path,.shape-slope-out polygon,.shape-slope-out [marker-end]').length};};
  const marks=s=>{s.manufacturingItems=[slMark({edge:'top',distance:3}),slMark({edge:'bottom',distance:3}),slMark({type:'hinge',edge:'left',distance:10})];},r=[];
  slOpen('custom',s=>{slCustom(slDoor)(s);marks(s);});r.push(see());setShapeMetricDetail(true);r.push(see());setShapeMetricDetail(false);
  slOpen('smart',s=>{s.w='37 5/8';s.h='82 9/16';s.smart=ssNormalize({elbowsOn:false,A:{out:'1/4',dir:'right'},C:{len:'82 11/16'},B:{out:'1/8',dir:'down'}});marks(s);});r.push(see());
  slOpen('custom',slCustom([[0,0],[0,60],[15,60],['15 1/16',40],['24 15/16',40],[25,60],[40,60],[40,0]]));r.push(see());
  return r;
 }),[3,3,2,2].map(n=>({outs:n,out:true,end:true,clear:true,arrow:0})));

 /* Аудит 04.12.2026: в мм «15.88» стояло снаружи пунктира, в дюймах «5/8» — в зазоре. Фигура владельца. */
 eq('число ухода у отвесной стены — между стеклом и пунктиром и в дюймах, и в мм (фигура владельца, 5/8 = 15.88)',await run(()=>{
  const see=()=>{const T=shapeDrawnPreviewTransform(shapeDraftResult()),Q=T.P.map(p=>shapeAt(T,p)),cx=Q.reduce((a,q)=>a+q[0],0)/Q.length,o=T.outs.find(x=>x.axis==='v'),c=[o.box.x+o.box.w/2,o.box.y+o.box.h/2];
   return [o.text,!fabPointInPoly(c,Q)&&Math.sign(c[0]-o.corner[0])===Math.sign(cx-o.corner[0])];};
  slOpen('custom',slCustom([[0,0],[50,'1/8'],['49 3/8','15 1/2'],['28 1/2','24 5/8'],[0,15]]));const r=[see()];setShapeMetricDetail(true);r.push(see());setShapeMetricDetail(false);return r;
 }),[['5/8',true],['15.88',true]]);
 eq('подпись метки — по её центру и на стекле, у прямой фигуры и у скошенной; в узком стекле — повёрнута; ряды размеров двух меток не накрывают друг друга',await run(()=>{
  const see=()=>{const T=shapeDrawnPreviewTransform(shapeDraftResult()),Q=T.P.map(p=>shapeAt(T,p)),d=slPrint();
   return [...d.querySelectorAll('.shape-mi-marker:not(.hole)')].map(g=>{const p=g.querySelector('g[transform^="translate"]').getAttribute('transform').match(/translate\(([-\d.e]+) ([-\d.e]+)\)/).slice(1).map(Number),x=[...g.querySelectorAll('text[data-raw]')].pop(),tx=+x.getAttribute('x'),ty=+x.getAttribute('y')-6,a=x.getAttribute('text-anchor'),turn=/rotate/.test(x.getAttribute('transform')||''),w=x.textContent.length*10.8,cx=turn?tx-5:a==='start'?tx+w/2:a==='end'?tx-w/2:tx;
    return [Math.min(Math.abs(cx-p[0]),Math.abs((turn?+x.getAttribute('y'):ty)-p[1]))<1.5,fabPointInPoly([cx,turn?+x.getAttribute('y'):ty],Q),turn];});};
  const all=[slMark({edge:'top',distance:12}),slMark({edge:'bottom',distance:12}),slMark({type:'hinge',edge:'left',distance:10}),slMark({edge:'right',distance:30})],r={};
  slOpen('rectangle',s=>{s.w='40';s.h='60';s.manufacturingItems=all;});r.rect=see();
  slOpen('custom',s=>{slCustom([[0,0],['1/8',60],[40,60],['39 3/4',0]])(s);s.manufacturingItems=all;});r.skew=see();
  slOpen('custom',s=>{slCustom([[0,0],['1/8',72],['6 1/8',72],[6,0]])(s);s.manufacturingItems=[slMark({type:'hinge',edge:'left',distance:20})];});r.narrow=see();
  slOpen('rectangle',s=>{s.w='40';s.h='60';s.manufacturingItems=[slMark({edge:'left',distance:10}),slMark({edge:'left',distance:20})];});
  const dims=[],T=shapeDrawnPreviewTransform(shapeDraftResult());T.collect=dims;shapeManufacturingMarkersSvg(null,T);r.rows=Math.abs(dims[0].pos-dims[1].pos)>=36;
  return r;
 }),{rect:[[true,true,false],[true,true,false],[true,true,false],[true,true,false]],skew:[[true,true,false],[true,true,false],[true,true,false],[true,true,false]],narrow:[[true,true,true]],rows:true});

 eq('бар раскладки — строго под 90° и на скошенном стекле; у DXF подпись метки — модель, размер — от угла; удалённая вершина забывает свой угол',await run(()=>{
  slOpen('custom',s=>{slCustom([[0,0],[0,60],[48,60],['48 1/4',0]])(s);s.muntin=shapeNormalizeMuntin({enabled:true,verticalBars:1,horizontalBars:2});});
  const bars=[...slPrint().querySelectorAll('.shape-muntin-bar')],T=shapeDrawnPreviewTransform(shapeDraftResult()),Q=T.P.map(p=>shapeAt(T,p)),r={bars:[!!T.at,bars.length>2,bars.every(b=>b.tagName==='rect'&&!b.getAttribute('transform')),bars.every(b=>{const n=k=>+b.getAttribute(k);return [n('x')+.5,n('x')+n('width')-.5].every(x=>fabPointInPoly([x,n('y')+n('height')/2],Q));})]};
  slDxf();sDraft.manufacturingItems=[slMark({edgeId:ShapeModule.dxfEdges(sDraft)[0].id,distance:2,model:'SCU4'})];render();
  const g=slSvg(shapeProdDxfDrawingSvg(false,true)).querySelector('.shape-mi-marker');r.dxf=[...g.querySelectorAll('text')].map(x=>x.textContent).sort();
  slOpen('custom',slCustom(slDoor));shapeLayoutShow('angle:PV2');shapeLayoutShow('angle:PV4');removePolygonVertex(1);r.angles=Object.keys(sDraft.drawingLayout);
  return r;
 }),{bars:[true,true,true,true],dxf:['2','SCU4'],angles:['angle:PV4']});
 eq('раскладка: число просвета — в своей ячейке, не на баре, не на линии другого размера; у узкой ячейки (Prairie) повёрнуто',await run(()=>{
  const skew=slCustom([[0,0],[0,60],[48,60],['48 1/4',0]]),see=(type,set,v,h)=>{
   slOpen(type,s=>{s.w='48';s.h='60';if(set)set(s);s.muntin=shapeNormalizeMuntin({enabled:true,verticalBars:2,horizontalBars:2,vertical:v||[],horizontal:h||[]});});
   const T=Object.assign({},shapeDrawnPreviewTransform(shapeDraftResult()),{collect:[]});shapeMuntinBarsSvg(T);
   const d=T.collect.filter(x=>x.cls==='clear').map(x=>({x,b:shapeSlopeChainBoxes(x)[0],lo:Math.min(x.a[x.vertical?1:0],x.b[x.vertical?1:0]),hi:Math.max(x.a[x.vertical?1:0],x.b[x.vertical?1:0])})),bars=shapeMuntinBoxes(T);
   return [d.length,d.some(q=>bars.some(b=>shapeSlopeBoxHit(q.b,b,0))),
    d.some(q=>{const m=q.x.vertical?q.b.y+q.b.h/2:q.b.x+q.b.w/2;return m<q.lo||m>q.hi;}),
    d.some(q=>d.some(z=>z.x.vertical!==q.x.vertical&&shapeSlopeSegHit(z.x.vertical?[z.x.pos,z.lo]:[z.lo,z.x.pos],z.x.vertical?[z.x.pos,z.hi]:[z.hi,z.x.pos],q.b))),
    d.filter(q=>q.x.upright||q.x.flat).length];
  };
  return [see('rectangle'),see('rectangle',null,['8','40'],['8','52']),see('rectangle',null,['4','44'],['4','56']),see('custom',skew),see('custom',skew,['8','40'],['8','52']),see('custom',skew,['4','44'],['4','56'])];
 }),[[6,false,false,false,0],[6,false,false,false,0],[6,false,false,false,4],/* скос уже (14.12.2026): у скошенного стекла повёрнуто столько же чисел, сколько у прямоугольника */
  [6,false,false,false,0],[6,false,false,false,0],[6,false,false,false,4]]);
 eq('Prairie: рамка на From edge от края держится при смене размера; обычная сетка хранится как раньше; не помещается — раскладки нет',await run(()=>{
  slOpen('rectangle',s=>{s.w='48';s.h='60';s.muntin=shapeNormalizeMuntin({enabled:true,verticalBars:3,horizontalBars:1,vertical:['5']});});
  const at=()=>{const g=shapeMuntinGeoForDraft();return g&&[g.geo.v,g.geo.h,g.result.count];},r={grid:sDraft.muntin.fromEdge===undefined&&sDraft.muntin.vertical[0]==='5'};
  setShapeMuntinSetup('layout','prairie');r.prairie=at();setShapeMuntinSetup('fromEdge','4 1/2');r.edge=at();sDraft.w='30';r.size=at();
  r.sections=shapeMuntinPriceText(sDraft.muntin).sections;r.saved=normalizeShapeDef(JSON.parse(JSON.stringify(sDraft))).muntin.fromEdge;
  setShapeMuntinSetup('fromEdge','');r.empty=sDraft.muntin.fromEdge;setShapeMuntinSetup('fromEdge','16');r.big=at();
  setShapeMuntinSetup('layout','grid');r.back=[sDraft.muntin.fromEdge===undefined,sDraft.muntin.verticalBars,sDraft.muntin.horizontalBars,at()[2]];
  return r;
 }),{grid:true,prairie:[[8,40],[8,52],4],edge:[[4.5,43.5],[4.5,55.5],4],size:[[4.5,25.5],[4.5,55.5],4],sections:9,saved:'4 1/2',empty:'4 1/2',big:null,back:[true,2,2,4]});
 await t.c.close();
};
