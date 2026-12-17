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
};
