/* Fabrication: отсчёт отверстия от кромки или угла, выбранных на чертеже (владелец 17.12.2026, чертёж цеха #3: «есть
   вариант чтобы измерять от края фигуры тоже», «4 великолепная идея», «Да, делай»). Мышью, как человек: Pick у
   Horizontal reference, тап по скосу — Left slant, 90° к кромке; Pick у Vertical reference, тап по нижнему левому
   углу — Corner ↙ bottom-left. Отверстие не двигается. Кромка вдоль оси — не выбирается. */
module.exports=async function({page,eq}){
 console.log('ref pick');const t=await page(undefined,{width:1600,height:950}),p=t.p;
 const press=async(x,y)=>{await p.mouse.move(x,y,{steps:3});await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(250);};
 const at=glass=>p.evaluate(q=>{const s=document.querySelector('svg.shape-drawn-production-interactive'),T=shapeRefPickTransform(),a=shapeAt(T,q),r=s.getBoundingClientRect(),v=s.viewBox.baseVal;return [r.x+a[0]*r.width/v.width,r.y+a[1]*r.height/v.height];},glass);
 const pick=async axis=>{await p.evaluate(a=>{const b=[...document.querySelectorAll('.shape-ref-pick button')][a==='h'?0:1];b.click();},axis);await p.waitForTimeout(150);};
 eq('Pick: скос — Left slant 90°, угол — Corner ↙; отверстие на месте; низ для ↔ не берётся; ↔ у скоса; ввод 4 — от того же скоса; сохранение и смена высоты держат отсчёт',await (async()=>{
  await p.evaluate(()=>{cancelShapeEdit();tab='configurators';openShapeNew('parallelogram');sDraft.thickness='10';
   sDraft.w='110 3/8';sDraft.h='42 9/16';sDraft.params.outOfSquare='27 9/16';sDraft=normalizeShapeDef(sDraft);
   sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'mi-l',type:'hole',diameter:'1/2',x:27.4375,y:6.875})];
   sManufacturingOpen=true;sManufacturingSelected='mi-l';render();});
  const f=await p.$('text=Fabrication');if(f)await f.click();await p.waitForTimeout(300);
  await p.evaluate(()=>{sManufacturingSelected='mi-l';render();});await p.waitForTimeout(150);
  const out={};await p.evaluate(()=>{window.__said=[];window.alert=m=>window.__said.push(m);});
  const st=()=>p.evaluate(()=>{const it=sDraft.manufacturingItems[0],q=shapeManufacturingHolePosition(it);
   return [it.hRef,shapeManufacturingEdgeLabel(it.hRef),shapeFrac16(q.hDistance),q.hBy,it.vRef,shapeManufacturingEdgeLabel(it.vRef),shapeFrac16(q.vDistance),it.x,it.y].join(' | ');});
  out.rows=await p.evaluate(()=>document.querySelectorAll('.shape-ref-pick-row').length);
  await pick('h');out.layer=await p.evaluate(()=>!!document.querySelector('.shape-ref-pick-layer'));
  await press(...(await at([13.78125,21.28125])));out.slant=await st();
  out.chips=await p.evaluate(()=>[...document.querySelectorAll('.shape-ref-by button')].map(b=>b.textContent+(b.classList.contains('on')?'*':'')).join(' '));
  await pick('v');await press(...(await at([0,0])));out.corner=await st();
  await pick('h');await press(...(await at([55,0])));out.along=await p.evaluate(()=>[window.__said.length,sDraft.manufacturingItems[0].hRef,!!sRefPick]);
  await p.evaluate(()=>{sRefPick=null;shapeSetDimBy('mi-l','h','h');});out.across=await st();
  await p.evaluate(()=>{shapeSetDimBy('mi-l','','h');shapeSetManufacturingHoleDistance('mi-l','h','4');});out.typed=await st();
  out.saved=await p.evaluate(()=>{const m=normalizeShapeDef(JSON.parse(JSON.stringify(sDraft))).manufacturingItems[0];return m.hRef+' '+m.vRef;});
  await p.evaluate(()=>shapeGeometryEdit(()=>{sDraft.h='44';}));out.h44=await st();
  out.layerGone=await p.evaluate(()=>!document.querySelector('.shape-ref-pick-layer'));
  return out;
 })(),{rows:2,layer:true,
  slant:'e0 | Left slant | 19 5/16 |  | bottom | Bottom | 6 7/8 | 27.4375 | 6.875',
  chips:'90° to edge* ↔ ↕',
  corner:'e0 | Left slant | 19 5/16 |  | c0 | Corner ↙ bottom-left | 6 7/8 | 27.4375 | 6.875',
  along:[1,'e0',true],
  across:'e0 | Left slant | 23 | h | c0 | Corner ↙ bottom-left | 6 7/8 | 27.4375 | 6.875',
  typed:'e0 | Left slant | 4 |  | c0 | Corner ↙ bottom-left | 6 7/8 | 9.1875 | 6.875',
  saved:'e0 c0',
  h44:'e0 | Left slant | 4 |  | c0 | Corner ↙ bottom-left | 6 7/8 | 9 | 6.875',
  layerGone:true});

 /* Отсчёт хранится номером кромки или угла, а номера меняются вместе с контуром. */
 const say=()=>p.evaluate(()=>{const it=sDraft.manufacturingItems.find(o=>o.id==='mi-p'),q=shapeManufacturingHolePosition(it),n=window.__said.length;window.__said=[];
  return [it.hRef+' '+shapeFrac16(q.hDistance),it.vRef+' '+shapeFrac16(q.vDistance),shapeFrac16(it.x)+','+shapeFrac16(it.y),n].join(' | ');});
 eq('правка 2D sketch: Pick остаётся на своей кромке и своём углу, когда номера сдвинулись, — и у повёрнутой фигуры; кромки нет — Left / Bottom, то же место и сообщение',await (async()=>{
  const out={};await p.evaluate(()=>{window.__said=[];cancelShapeEdit();tab='configurators';openShapeNew('rectangle');sDraft.thickness='6';const SK=ShapeSketch,S=SK.empty(),ids=[[0,0],[40,0],[50,30],[0,30]].map(q=>SK.addPt(S,q[0],q[1]).id);
   ids.forEach((id,i)=>SK.addSide(S,id,ids[(i+1)%4]));shapeSketchSave(S);shapeLaySet(sDraft,'drawn',0);
   sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'mi-p',type:'hole',diameter:'1/2',x:20,y:10,hRef:'e1',vRef:'c3'})];render();window.__said=[];
   /* сторону 1 разделили точкой: стороны и углы после неё — на номер дальше */
   window.rpSplit=(k,x,y)=>{const S=SK.clone(sDraft.source.sketch),e=S.E[k],b=e.b,q=SK.addPt(S,x,y).id;e.b=q;SK.addSide(S,q,b);shapeSketchSave(S);};
   window.rpSwap=k=>{const S=SK.clone(sDraft.source.sketch),e=S.E[k];S.E=S.E.filter(o=>o!==e);SK.addSide(S,e.a,e.b);shapeSketchSave(S);};});
  out.start=await say();await p.evaluate(()=>rpSplit(0,20,-2));out.split=await say();
  out.turned=await p.evaluate(()=>{const key=ref=>{const s=sDraft.source.preview.segments.findIndex(g=>g.at===+ref.slice(1));return sDraft.source.keys[s];},it=()=>sDraft.manufacturingItems.find(o=>o.id==='mi-p');
   shapeLaySet(sDraft,'edge',3);it().hRef='e1';it().vRef='c0';const was=[key('e1'),key('e0')],P=JSON.stringify(shapeLayUnmap(sDraft.source.lay,[it().x,it().y]).map(v=>+v.toFixed(3)));rpSplit(4,25,-1.4);
   const o=sDraft.source.lay,near=JSON.stringify(shapeLayUnmap(o,[it().x,it().y]).map(v=>+v.toFixed(3)))===P,r=[key(it().hRef)===was[0],it().vRef[0]==='c'&&key('e'+it().vRef.slice(1))===was[1],near,window.__said.length];window.__said=[];return r;});
  await p.evaluate(()=>{shapeLaySet(sDraft,'drawn',0);const it=sDraft.manufacturingItems.find(o=>o.id==='mi-p'),s=sDraft.source.preview.segments,k=sDraft.source.keys.indexOf(sDraft.source.sketch.E[1].id);it.hRef='e'+s[k].at;it.vRef='bottom';window.rpAt=[it.x,it.y];rpSwap(1);});
  out.gone=await p.evaluate(()=>{const it=sDraft.manufacturingItems.find(o=>o.id==='mi-p'),r=[it.hRef,it.vRef,Math.hypot(it.x-rpAt[0],it.y-rpAt[1])<1e-6,window.__said.join('|')];window.__said=[];return r;});
  return out;
 })(),{start:'e1 22 1/8 | c3 20 | 20,10 | 0',split:'e2 22 1/8 | c4 20 | 20,12 | 0',turned:[true,true,true,0],gone:['left','bottom',true,'1 hole size was measured from a removed edge or corner. It now goes from Left or Bottom.']});
 eq('Custom: точку убрали — номера Pick сдвинулись за своими кромками; убрали саму кромку или добавили точку на неё — Left / Bottom, то же место, сообщение; старый номер без кромки подписан Left',await (async()=>{
  const out={},set=(h,v)=>p.evaluate(([h,v])=>{window.__said=[];cancelShapeEdit();tab='configurators';openShapeNew('custom');sDraft.thickness='6';sDraft.polygon=[[0,0],[20,-3],[40,0],[50,30],[0,30]].map((q,i)=>({id:'PV'+(i+1),x:String(q[0]),y:String(q[1])}));shapeCustomApplyResolved();
   sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'mi-p',type:'hole',diameter:'1/2',x:20,y:13,hRef:h,vRef:v})];render();window.__said=[];},[h,v]);
  await set('e2','c4');out.start=await say();await p.evaluate(()=>removePolygonVertex(1));out.before=await say();
  await set('e2','c4');await p.evaluate(()=>removePolygonVertex(3));out.edge=await say();
  await set('e2','c4');await p.evaluate(()=>addPolygonVertex());out.added=await say();
  await set('e4','bottom');await p.evaluate(()=>addPolygonVertex());out.last=await say();
  await set('e9','c9');out.stale=await p.evaluate(()=>{const q=shapeManufacturingHolePosition(sDraft.manufacturingItems[0]);return [shapeManufacturingEdgeLabel(q.hRef),shapeFrac16(q.hDistance),shapeManufacturingEdgeLabel(q.vRef),shapeFrac16(q.vDistance)].join(' ');});
  return out;
 })(),{start:'e2 23 1/16 | c4 17 | 20,13 | 0',before:'e1 23 1/16 | c3 17 | 20,13 | 0',edge:'left 20 | c3 17 | 20,13 | 1',added:'e2 23 1/16 | c4 17 | 20,13 | 0',last:'left 18 1/8 | bottom 15 13/16 | 20,13 | 1',stale:'Left 20 Bottom 15 13/16'});
 eq('Smart: вырез в углу добавляет точки — Pick идёт за своей кромкой и углом, отверстие на месте; угла больше нет — Left / Bottom и сообщение, когда размеры набраны; ширину поменяли — от правой кромки то же число',await (async()=>{
  const out={},run=async(h,v,more)=>{await p.evaluate(([h,v])=>{window.__said=[];cancelShapeEdit();tab='configurators';openShapeNew('smart');sDraft.w='48';sDraft.h='60';sDraft.thickness='6';render();
    sDraft.manufacturingItems=[shapeNormalizeManufacturingItem({id:'mi-p',type:'hole',diameter:'1/2',x:20,y:10,hRef:h,vRef:v})];render();
    setShapeCorner('tr','single');setShapeC('4');setShapeC('41');setShapeExtra('E','30');setShapeExtra('F','1');setShapeExtra('F','15');},[h,v]);
   const early=await p.evaluate(()=>window.__said.length);await p.waitForTimeout(800);if(more)await p.evaluate(()=>setShapeField('w','50'));
   return await p.evaluate(()=>{const it=sDraft.manufacturingItems[0],q=shapeManufacturingHolePosition(it);return [shapeManufacturingEdgeLabel(q.hRef)+' '+shapeFrac16(q.hDistance),shapeManufacturingEdgeLabel(q.vRef)+' '+shapeFrac16(q.vDistance),it.x+','+it.y].join(' | ');})+' | '+early+' '+await p.evaluate(()=>window.__said.length);};
  out.corner=await run('left','c3');out.bottom=await run('left','e3');out.right=await run('e2','bottom');out.wider=await run('e2','bottom',true);out.gone=await run('c2','c2');
  return out;
 })(),{corner:'Left 20 | Corner ↘ bottom-right 10 | 20,10 | 0 0',bottom:'Left 20 | Bottom edge 10 | 20,10 | 0 0',right:'Right edge 28 | Bottom 10 | 20,10 | 0 0',wider:'Right edge 28 | Bottom 10 | 22,10 | 0 0',gone:'Left 20 | Bottom 10 | 20,10 | 0 1'});
};
