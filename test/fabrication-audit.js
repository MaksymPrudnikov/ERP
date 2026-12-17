/* Fabrication и вырезы: находки аудита 13.12.2026 (Claude и Codex).
   - Число на чертеже: первая цифра «20» роняла фигуру в Invalid Shape; клик по числу попадал в чужую линию.
   - Петля при скруглённом угле вставала ниже клика ровно на R; R с чертежа не доходил до открытой карточки.
   - Новый Stamp — первым в списке; Ø выреза не ложится на число ширины; R своего выреза, который не помещается, — отказ.
   - DXF With cutouts: отверстия внахлёст — один контур, два одинаковых — один круг, окно внутри отверстия — без лишней петли;
     предупреждение об отверстии на стороне окна — правда. Нажатие — как у человека, 90 мс.
   - Петля на внутренней кромке L, втором скате, вырезанном угле Smart (14.12.2026); второй радиус — на свободный угол; Find в библиотеке — во всю ширину. */
module.exports=async function({page,eq}){
 console.log('fabrication audit 13.12');const t=await page(undefined,{width:1600,height:950}),p=t.p;
 const press=async(x,y)=>{await p.mouse.move(x,y,{steps:3});await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(200);};
 await p.evaluate(()=>{
  window.faOpen=mod=>{cancelShapeEdit();tab='configurators';openShapeNew('rectangle');sDraft.w='50';sDraft.h='60';sDraft.thickness='10';sWorkspaceTab='cutout';sView='production';if(mod)mod();render();};
  window.faHole=(x,y,d,id)=>shapeNormalizeManufacturingItem({id:id||'mi-'+x+'-'+y+'-'+d+'-'+Math.random().toString(36).slice(2,6),type:'hole',x,y,diameter:String(d)});
  window.faOk=()=>shapeDraftResult().valid;
  /* Середина числа с ключом key на экране. */
  window.faNum=key=>{const n=[...document.querySelectorAll('#shapeLivePreview [data-layout-key]')].find(e=>e.getAttribute('data-layout-key')===key);const x=(n.matches('text')?n:n.querySelector('text')).getBoundingClientRect();return [x.x+x.width/2,x.y+x.height/2];};
  window.faAt=(x,y)=>{const T=shapeDrawnPreviewTransform(shapeDraftResult()),s=document.querySelector('#shapeLivePreview svg'),q=shapeAt(T,[x,y]),a=s.createSVGPoint();a.x=q[0];a.y=q[1];const w=a.matrixTransform(s.getScreenCTM());return [w.x,w.y];};
 });

 eq('число на чертеже: «20» у центра окна 4 × 4 — после «2» чертёж и поле на месте (красное), после «0» центр 20; R 60 не влезает — красное, Enter — окно называет самый большой радиус для угла (A2) и оставляет R 5',await (async()=>{
  await p.evaluate(()=>{faOpen();addShapeFeature('cutout');render();window.said=[];window.alert=m=>said.push(String(m));});
  const id=await p.evaluate(()=>sDraft.features.find(f=>f.type==='cutout').id),val=()=>p.evaluate(()=>{const f=sDraft.features.find(f=>f.type==='cutout');return inch(f.y)+inch(f.height)/2;});
  await press(...(await p.evaluate(i=>faNum(i+':v'),id)));const box=p.locator('input[data-layout-edit]');await box.fill('');await p.keyboard.type('2',{delay:60});
  const one=[await p.evaluate(()=>faOk()),await box.evaluate(n=>n.classList.contains('bad'))];await p.keyboard.type('0',{delay:60});const two=[await p.evaluate(()=>faOk()),await box.evaluate(n=>n.classList.contains('bad')),await val()];await p.keyboard.press('Enter');
  await p.evaluate(()=>{faOpen(()=>{sDraft.features=[{id:'r1',type:'radius',vertexId:shapeDraftGeometry().vertices[0].id,radius:'5'}];});said.length=0;});
  const key=await p.evaluate(()=>'radius:R:'+sDraft.features[0].vertexId);await press(...(await p.evaluate(k=>faNum(k),key)));const rb=p.locator('input[data-layout-edit]');await rb.fill('');await p.keyboard.type('60',{delay:60});
  const r=[await p.evaluate(()=>faOk()),await rb.evaluate(n=>n.classList.contains('bad'))];await p.keyboard.press('Enter');await p.waitForTimeout(150);
  return {one,two,r,after:await p.evaluate(()=>[faOk(),sDraft.features[0].radius==='5'||sDraft.features[0].radius==='6',/^R 60 does not fit corner \S+\. The largest radius that fits is R /.test(said[0])&&said.length===1])};
 })(),{one:[true,true],two:[true,false,20],r:[true,true],after:[true,true,true]});

 eq('клик по числу под чужой линией размера берёт число; R, введённый на чертеже, — сразу в открытой карточке',await (async()=>{
  await p.evaluate(()=>{faOpen(()=>{sDraft.manufacturingItems=[faHole(15,20.125,.5,'mi-a')];});addShapeFeature('cutout');render();});
  const at=await p.evaluate(()=>faNum('mi-a:v'));const strip=await p.evaluate(([x,y])=>{const g=document.querySelector('#shapeLivePreview svg [data-layout-key$="|line"]'),s=g.ownerSVGElement;const r=document.createElementNS('http://www.w3.org/2000/svg','line');const q=s.createSVGPoint();q.x=x;q.y=y;const w=q.matrixTransform(g.getScreenCTM().inverse());
   /* Полоса ловли чужой линии — поверх числа, как у окна рядом. */
   r.setAttribute('class','shape-layout-hit');r.setAttribute('x1',w.x-40);r.setAttribute('x2',w.x+40);r.setAttribute('y1',w.y);r.setAttribute('y2',w.y);r.setAttribute('stroke','transparent');r.setAttribute('stroke-width','12');g.appendChild(r);s.appendChild(g);
   return [document.elementFromPoint(x,y)===r,g.getAttribute('data-layout-key')!=='mi-a:v'];},at);
  await press(...at);const picked=await p.evaluate(()=>(document.querySelector('input[data-layout-edit]')||{getAttribute:()=>''}).getAttribute('data-layout-edit'));
  await p.evaluate(()=>{faOpen();addShapeFeature('radius');render();});const key=await p.evaluate(()=>'radius:R:'+sDraft.features[0].vertexId);await press(...(await p.evaluate(k=>faNum(k),key)));await p.locator('input[data-layout-edit]').fill('5');await p.keyboard.press('Enter');await p.waitForTimeout(150);
  return {strip,picked,card:await p.evaluate(()=>[...document.querySelectorAll('#shapeEditorRoot input:not([data-layout-edit])')].some(i=>i.value==='5'))};
 })(),{strip:[true,true],picked:'mi-a:v',card:true});

 eq('угол R 5: петля кликом встаёт туда, куда нажали (45), а не на R ниже',await (async()=>{
  await p.evaluate(()=>{faOpen(()=>{sDraft.features=[{id:'r1',type:'radius',vertexId:'BL',radius:'5'}];});shapeHwLibOpen('hinge');shapeHwLibPick('hw-hinge-gen037');});await p.waitForTimeout(200);
  await press(...(await p.evaluate(()=>faAt(0,45))));return p.evaluate(()=>{const it=sDraft.manufacturingItems[0];return [it.edge,Math.abs(it.distance-45)<.5];});
 })(),['left',true]);

 eq('новый Stamp — первым, хотя есть отверстие и петля; добавили отверстие — первым оно',await p.evaluate(()=>{
  faOpen(()=>{sDraft.manufacturingItems=[faHole(10,10,.5,'mi-h'),shapeNormalizeManufacturingItem({id:'mi-c',type:'clamp',edge:'left',distance:30})];});sMarksTop='';
  const first=()=>document.querySelector('#shapeEditorRoot [data-mi-card]').getAttribute('data-mi-card');addShapeFeature('stamp');const st=sDraft.features.find(f=>f.type==='stamp').id,a=first()===st;
  sMarksTop='';render();return [a,first()];
 }),[true,'mi-c']);

 eq('Sizes у GEN037 на четырёх кромках: Ø не ложится ни на ширину, ни на глубину; свой вырез: R 9 не помещается — отказ, R 1 — принят',await p.evaluate(()=>{
  const hit=[];['left','right','top','bottom'].forEach(edge=>{faOpen();const row=hardwareModelById('hw-hinge-gen037'),it=shapeNormalizeManufacturingItem({id:'k1',type:'hinge',edge,distance:25});shapeHwApplyModel(it,row);it.onDrawing='sizes';sDraft.manufacturingItems=[it];render();
   const box=k=>{const n=[...document.querySelectorAll('#shapeLivePreview [data-layout-key]')].find(e=>e.getAttribute('data-layout-key')===k);return (n.matches('text')?n:n.querySelector('text')).getBoundingClientRect();},o=box('hws:k1:h0');
   ['k1:sw','k1:sd'].forEach(k=>{const b=box(k);if(Math.min(o.right,b.right)-Math.max(o.left,b.left)>1&&Math.min(o.bottom,b.bottom)-Math.max(o.top,b.top)>1)hit.push(edge+' '+k);});});
  const SK=ShapeSketch,s=SK.empty(),P=[[0,0],[4,0],[4,2],[0,2]].map(q=>SK.addPt(s,...q));P.forEach((q,i)=>SK.addSide(s,q.id,P[(i+1)%4].id));SK.set(s,{k:'dx',p:P[0].id,q:P[1].id},4);SK.set(s,{k:'dy',p:P[1].id,q:P[2].id},2);s.V[P[2].id]={r:.5};s.V[P[3].id]={r:.5};
  const cut=shapeHwCutOwnFromSketch(shapeSketchPreview(s).preview.points,s),big=shapeHwOwnSetDim(cut,'r:'+P[3].id,9),one=shapeHwOwnSetDim(cut,'r:'+P[3].id,1);
  return {hit,big:big.error||'принят',one:!one.error&&one.type};
 }),{hit:[],big:'R 9 does not fit this outline.',one:'own'});

 eq('DXF With cutouts: внахлёст — один контур и предупреждение; два одинаковых — один круг; окно внутри отверстия — одна петля; отверстие на стороне окна — «only its part»',await p.evaluate(()=>{
  const run=(items,feats)=>{faOpen(()=>{sDraft.manufacturingItems=items;if(feats)sDraft.features=feats;});const r=shapeDraftResult(),hw=shapeHwGlassCuts(r.cutting.finishedPoints,(r.featureGeometry.cutouts||[]).map(x=>x.points)),txt=ShapeModule.finishedDxf(r,hw),n=k=>(txt.match(new RegExp('\\n'+k+'\\n','g'))||[]).length;return [hw.inner.length,n('CIRCLE'),n('ARC'),(r.warns||[]).filter(w=>/ole/.test(w))];};
  const win=(x,y,w,h)=>({id:'win',type:'cutout',x:String(x),y:String(y),width:String(w),height:String(h),cornerRadius:'0'});
  return {pair:run([faHole(20,20,1),faHole(20.5,20,1)]),twice:run([faHole(3,3,1),faHole(3,3,1)]),swallow:run([faHole(11,30,9)],[win(10.5,29,1,2)]).slice(0,3),side:run([faHole(15,25,1)],[win(15,20,20,20)])[3]};
 }),{pair:[1,0,2,['Holes at 20″, 20″ and 20 1/2″, 20″ overlap.']],twice:[0,1,0,['Holes at 3″, 3″ and 3″, 3″ overlap.']],swallow:[1,1,0],side:['Hole at 15″, 25″: the center is inside a cutout — only its part on the glass is in the DXF.']});
 /* Владелец 14.12.2026: «а почему нельзя на L внутреннюю кромку?» — можно на любую прямую кромку Custom и Smart. */
 await p.evaluate(()=>{
  window.faPoly=pts=>{cancelShapeEdit();tab='configurators';openShapeNew('custom');sDraft.polygon=pts.map((q,i)=>({id:'PV'+(i+1),x:String(q[0]),y:String(q[1])}));sDraft.w=String(Math.max(...pts.map(q=>q[0])));sDraft.h=String(Math.max(...pts.map(q=>q[1])));sDraft.thickness='10';sWorkspaceTab='cutout';sView='production';said.length=0;render();};
  window.faL=()=>faPoly([[0,0],[0,60],[20,60],[20,20],[50,20],[50,0]]);window.faMi=()=>sDraft.manufacturingItems.map(i=>[i.edge,i.onEdge||'',Math.round(i.distance),shapeMiRef(i.id)].join(' '));
  window.faMid=e=>[(e.start[0]+e.end[0])/2,(e.start[1]+e.end[1])/2];});
 const put=async(x,y,model)=>{await p.evaluate(m=>{shapeStartManufacturingPlacement('hinge');if(m)sManufacturingPlace.modelId=m;render();},model||'');await press(...(await p.evaluate(q=>faAt(q[0],q[1]),[x,y])));};
 eq('L (Custom): клик по внутренней кромке ставит петлю туда — отсчёт от наружного угла; крайние — как были, без номера кромки; перенос и выбор в списке Edge',await (async()=>{
  await p.evaluate(()=>faL());await put(20,40);await put(35,20);await put(0,40);await put(50,10);const put4=await p.evaluate(()=>[faMi(),said.length]);
  const card=await p.evaluate(()=>{const it=sDraft.manufacturingItems;sManufacturingSelected=it[0].id;render();const sel=document.querySelector(`[data-mi-card="${it[0].id}"] select`);return [shapeMiEdgeTitle(it[0]),shapeMiEdgeTitle(it[2]),sel.selectedOptions[0].textContent,[...sel.options].map(o=>o.textContent).slice(4)];});
  await p.evaluate(()=>{const id=sDraft.manufacturingItems[0].id;sDraft.manufacturingItems.length=1;shapeMoveManufacturingItem(id);});await press(...(await p.evaluate(()=>faAt(0,30))));const moved=await p.evaluate(()=>faMi());
  const list=await p.evaluate(()=>{const id=sDraft.manufacturingItems[0].id;shapeSetManufacturingEdge(id,'on:E:PV4');const a=faMi();shapeSetManufacturingEdge(id,'bottom');return [a[0],faMi()[0]];});
  return {put4,card,moved,list};
 })(),{put4:[['right E:PV3 20 end','top E:PV4 15 end','left  40 start','right  10 start'],0],card:['Edge C (right, 40″)','Left','Edge C (right, 40″)',['Edge C (right, 40″)','Edge D (top, 30″)']],moved:['left  30 start'],list:['top E:PV4 30 end','bottom  30 start']});

 eq('L из Custom и такая же из 2D sketch: вырезы внутренних кромок в DXF With cutouts снимают одно и то же; число на чертеже и в карточке меняет место; Center — середина',await p.evaluate(()=>{
  const area=P=>Math.abs(fabSignedArea(P)),mk=o=>{const it=shapeNormalizeManufacturingItem(Object.assign({type:'hinge'},o));shapeHwApplyModel(it,hardwareModelById('hw-hinge-gen037'));return it;};
  faL();sDraft.manufacturingItems=[mk({id:'a',edge:'right',onEdge:'E:PV3',distance:15}),mk({id:'b',edge:'top',onEdge:'E:PV4',distance:18})];render();
  const r=shapeDraftResult(),hw=shapeHwGlassCuts(r.cutting.finishedPoints,[]),custom=[r.valid,hw.outer.length,+area(hw.outer[0]).toFixed(3)],x=hw.outer[0].some(q=>Math.abs(q[0]-18.25)<.3&&Math.abs(q[1]-35)<2),drawn=document.querySelectorAll('#shapeLivePreview .shape-mi-marker.hinge').length;
  shapeSetManufacturingDistance('a','12');const typed=faMi()[0];shapeSetDimRef('a','e','mid');const mid=faMi()[0];
  render();shapeSketchOpen();const k=ShapeSketch.empty(),Q=[[0,0],[50,0],[50,20],[20,20],[20,60],[0,60]].map(q=>ShapeSketch.addPt(k,q[0],q[1]).id);Q.forEach((id,i)=>ShapeSketch.addSide(k,id,Q[(i+1)%Q.length]));window.confirm=()=>true;shapeSketchWin.app.set(k);document.querySelector("[data-sk='save']").click();
  const E=ShapeModule.dxfEdges(sDraft),v=E.find(e=>e.p1[0]===20&&e.p2[0]===20),h=E.find(e=>e.p1[1]===20&&e.p2[1]===20);sDraft.manufacturingItems=[mk({id:'a',edgeId:v.id,distance:15}),mk({id:'b',edgeId:h.id,distance:12})];
  const pr=ShapeModule.dxfProductionResult(sDraft),sk=shapeHwGlassCuts(pr.cutting.finishedPoints,[]);return {same:custom[2]===+area(sk.outer[0]).toFixed(3)&&custom[2]<1800,custom:custom.slice(0,2),x,drawn,typed,mid,plain:shapeNormalizeManufacturingItem({type:'hinge',edge:'left',distance:3}).onEdge===undefined};
 }),{same:true,custom:[true,1],x:true,drawn:2,typed:'right E:PV3 12 start',mid:'right E:PV3 20 mid',plain:true});

 eq('другие формы: второй скат, кромки вырезанного угла Smart, колено; прямоугольник, Raked, круг — только четыре крайние',await p.evaluate(()=>{
  const more=()=>shapeMiAllEdges().filter(e=>!e.outer).map(e=>e.id+' '+e.edge),snap=()=>shapeMiAllEdges().every(e=>{const m=faMid(e),n=shapeNearestManufacturingEdge(m[0],m[1],shapeManufacturingGeometry());return n.error<.01&&(n.onEdge||n.edge)===(e.outer?e.edge:e.id);});
  const out={};faPoly([[0,0],[0,40],[25,60],[50,40],[50,0]]);out.gable=[more(),snap()];
  const open=(t,w,h)=>{cancelShapeEdit();openShapeNew(t);sDraft.w=w;sDraft.h=h;sDraft.thickness='10';render();};
  open('smart','50','60');setShapeCorner('tr','single');setShapeExtra('E','14');setShapeExtra('F','10');out.smart=[more(),snap()];
  out.none=['rectangle','raked','triangle','parallelogram','circle','oval'].filter(t=>{open(t,'40','40');return more().length;});
  out.keys=shapeVertexEdgeKeys([{outEdge:'A'},{outEdge:'A'},{outEdge:'D'},{}]);return out;
 }),{gable:[['E:PV3 top'],true],smart:[['E right','F top'],true],none:[],keys:['A','A#2','D','E4']});

 eq('фигуру правят: угол двигают — петля держит число; кромка стала круче 45° — отсчёт от того же угла; угол удалили — предупреждение, метка на крайней, Edge просит выбрать; фигура рабочая',await p.evaluate(()=>{
  const add=(e,id,d)=>{sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'k',type:'clamp',edge:e,onEdge:id,distance:d})];render();},at=()=>{const q=shapeManufacturingEdgePoint(sDraft.manufacturingItems[0],shapeManufacturingGeometry());return [q.x,q.y].map(v=>Math.round(v*10)/10).join();},warn=()=>shapeDraftResult().warns.filter(w=>/its edge was removed/.test(w)).length;
  const out={};faL();add('top','E:PV4',10);shapeGeometryEdit(()=>{sDraft.polygon[3].y='30';sDraft.polygon[4].y='30';});render();out.up=at();
  faL();add('top','E:PV4',10);sDraft.polygon[3].y='58';const before=at();render();out.turn=[faMi()[0].split(' ').slice(0,2).join(' '),before===at()];
  faL();add('top','E:PV4',10);removePolygonVertex(3);const sel=()=>document.querySelector('[data-mi-card="k"] select');sManufacturingSelected='k';render();out.gone=[shapeDraftResult().valid,warn(),sel().selectedOptions[0].textContent,sDraft.manufacturingItems[0].onEdge];
  addPolygonVertex();out.reused=sDraft.manufacturingItems[0].onEdge;shapeSetManufacturingEdge('k','top');out.fixed=[warn(),sDraft.manufacturingItems[0].onEdge===undefined];return out;
 }),{up:'30,30',turn:['right E:PV4',true],gone:[true,1,'Removed edge — pick one','removed'],reused:'removed',fixed:[0,true]});

 eq('стороны нет — в списке Edge её нет: у треугольника и крутого «домика» «Top» ставил петлю на низ; старая метка становится Bottom на том же месте',await p.evaluate(()=>{
  const list=()=>{sManufacturingSelected='k';render();return [...document.querySelector('[data-mi-card="k"] select').options].map(o=>o.textContent).filter(x=>/^(Left|Right|Top|Bottom)$/.test(x)).join();},put=()=>{sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'k',type:'hinge',edge:'top',distance:12})];},at=()=>{const it=sDraft.manufacturingItems[0],q=shapeManufacturingEdgePoint(it,shapeManufacturingGeometry());return [it.edge,Math.round(q.x),Math.round(q.y)].join(' ');};
  const out={};cancelShapeEdit();openShapeNew('triangle');sDraft.w='50';sDraft.h='60';sDraft.thickness='10';sWorkspaceTab='cutout';sView='production';put();out.tri=[list(),at()];
  faPoly([[0,0],[0,45],[15,71],[37,45],[37,0]]);put();out.house=[list(),at()];faPoly([[0,0],[0,40],[25,60],[50,40],[50,0]]);put();out.flat=[list(),at().split(' ')[0]];return out;
 }),{tri:['Left,Right,Bottom','bottom 12 0'],house:['Left,Right,Bottom','bottom 12 0'],flat:['Left,Right,Bottom,Top','top']});

 eq('+ Radius подряд — каждый раз свободный угол, чертёж на месте; углы кончились — сказано; Find в библиотеке вырезов — во всю ширину',await p.evaluate(()=>{
  faOpen();said.length=0;const ok=[];for(let i=0;i<4;i++){addShapeFeature('radius');ok.push(faOk());}const n=new Set(sDraft.features.map(f=>f.vertexId)).size;addShapeFeature('radius');const out={ok,n,count:sDraft.features.length,said:said.slice()};
  faOpen();shapeHwLibOpen('hinge');const f=document.querySelector('.shape-hw-head input').getBoundingClientRect(),h=document.querySelector('.shape-hw-head').getBoundingClientRect();return Object.assign(out,{find:Math.round(h.width-f.width)});
 }),{ok:[true,true,true,true],n:4,count:4,said:['Every corner already has a radius.'],find:0});
 await t.c.close();
};
