/* Форма из DXF, 25.11.2026 (владелец тестировал треугольник из файла):
   - «где сверху бордер?» — вершина треугольника даёт бордер сверху, число,
     введённое на прямую сторону, остаётся;
   - чертёж DXF — как у обычной формы: длины кромок, отступ вершины, в мм —
     ещё углы (в дюймах углы по выбору, drawing-slope); печать — тот же чертёж;
   - Cutting allowance до 10″;
   - штамп без рамки, тянется мышкой, по умолчанию весь на стекле; клик
     считается в той же рамке, что и чертёж («штамп поплыл»);
   - «мм можно тянуть, а инчи нельзя», «нажимаю мм, открываю Cutting DXF —
     кнопка мм пропадает, даже когда вернулся в Production Drawing». */
module.exports=async function({page,eq}){
 console.log('dxf-drawing');const t=await page();
 await t.p.evaluate(()=>{
  const g=(...kv)=>{let s='';for(let i=0;i<kv.length;i+=2)s+=kv[i]+'\n'+kv[i+1]+'\n';return s;};
  const pts=[[0,0],[78.8125,0],[39.40625,84.375]];
  const text=g(0,'SECTION',2,'HEADER',9,'$INSUNITS',70,1,0,'ENDSEC')+g(0,'SECTION',2,'ENTITIES')+g(0,'LWPOLYLINE',8,'0',90,3,70,1)+pts.map(p=>g(10,p[0],20,p[1])).join('')+g(0,'ENDSEC',0,'EOF');
  window.dxTri=()=>{const r=shapeParseFusionDxf(text);tab='configurators';openShapeNew('rectangle');sDraft.thickness='6';sDraft.name='Tri';
   sDraft.source={kind:'dxf',fileName:'U1 OF 3.dxf',fileSize:2400,uploadedAt:'2026-11-24T12:00:00.000Z',note:'',preview:r.preview};
   sDraft.w=frac64(r.preview.width16/16);sDraft.h=frac64(r.preview.height16/16);render();};
 });
 eq('Safety Border: вершина треугольника — верх; ручное число на основании — низ',await t.p.evaluate(()=>{
  dxTri();const pad=()=>{const fp=ShapeModule.dxfCuttingPlan(sDraft).footprint;return [fp.pad.left,fp.pad.right,fp.pad.top,fp.pad.bottom];};
  const auto=pad();sDraft.safetyBorderEdges={seg1:'20',seg2:'20',seg3:'20'};const manual=pad();
  const preset=normalizeShapeDef(Object.assign(newShapeDef('triangle'),{w:'78 13/16',h:'84 3/8',thickness:'6'}));preset.params.topOffset='39 13/32';
  const fp=ShapeModule.compute(preset).cutting.footprint;
  const rect=normalizeShapeDef(Object.assign(newShapeDef('rectangle'),{w:'48',h:'36',thickness:'6'}));rect.safetyBorderEdges={A:'2'};
  /* Прямоугольник: ручной бордер прямой стороны — только на свою сторону. */
  const rp=ShapeModule.compute(rect).cutting.footprint;
  return {auto,manual,preset:[fp.pad.top,fp.pad.bottom],rect:rp.sides.length+':'+Object.values(rp.pad).sort().join(',')};
 }),{auto:[1,1,1,0],manual:[20,20,20,20],preset:[1,0],rect:'1:0,0,0,2'});
 eq('чертёж DXF: длины кромок, отступ вершины, углов сами не ставим, шапки на экране нет (10.12.2026); мм — мм, углы и в мм по выбору (08.12.2026); печать — тот же чертёж',await t.p.evaluate(()=>{
  dxTri();setShapeMetricDetail(false);sView='production';render();
  const txt=s=>{const d=document.createElement('div');d.innerHTML=s;return d.textContent;};
  const inch=txt(document.getElementById('shapeLivePreview').innerHTML),print=txt(shapeSheetSvgBody(shapeDraftResult(),false));
  setShapeMetricDetail(true);const mm=txt(document.getElementById('shapeLivePreview').innerHTML);setShapeMetricDetail(false);
  return {sides:(inch.match(/93 1\/8/g)||[]).length,apex:inch.includes('39 7/16'),angle:[...document.querySelectorAll('#shapeLivePreview .shape-angle-arc')].length,noHead:!inch.includes('PRODUCTION DRAWING')&&!inch.includes('Tri · DXF'),
   oldRed:!!document.querySelector('#shapeLivePreview .shape-dxf-dim-line'),print:print.includes('39 7/16')&&print.includes('93 1/8'),
   mm:mm.includes('2365.34')&&mm.includes('1000.92')&&!mm.includes('(50.06°)')&&!document.querySelector('#shapeLivePreview .shape-angle-label'),mmButton:!document.querySelector('.shape-metric-toggle').disabled};
 }),{sides:2,apex:true,angle:0,noHead:true,oldRed:false,print:true,mm:true,mmButton:true});
 eq('Cutting allowance: 5″ принимается, 12″ — нет',await t.p.evaluate(()=>{
  dxTri();setShapeEdgeAllowanceEdge('seg1','5');const a=(sDraft.edgeAllowances||{}).seg1;setShapeEdgeAllowanceEdge('seg2','12');
  return [a,(sDraft.edgeAllowances||{}).seg2||null,SHAPE_ALLOWANCE_MAX_IN];
 }),['5',null,10]);
 eq('штамп: весь на стекле, без рамки, мышкой — на новое место; клик — в рамке чертежа',await t.p.evaluate(async()=>{
  dxTri();addShapeFeature('stamp');sView='production';render();
  const f=sDraft.features.find(x=>x.type==='stamp'),T=shapeProdDxfTransform(),P=T.P,spec=shapeStampDrawingSpec(f),hw=spec.w/2/T.sc,hh=spec.h/2/T.sc,x=inch(f.x),y=inch(f.y);
  const inside=[[-hw,-hh],[hw,-hh],[hw,hh],[-hw,hh]].every(d=>fabPointInPoly([x+d[0],y+d[1]],P));
  const el=document.querySelector('#shapeLivePreview .shape-temper-stamp[data-stamp-id]'),frame=el.querySelector('rect').getAttribute('stroke');
  const svg=el.ownerSVGElement,r=el.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2,k=svg.getBoundingClientRect().width/svg.viewBox.baseVal.width;
  const ev=(type,x2,y2,target)=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,clientX:x2,clientY:y2,pointerId:1,button:0}));
  ev('pointerdown',cx,cy,el);ev('pointermove',cx-10*T.sc*k,cy-5*T.sc*k,el);ev('pointerup',cx-10*T.sc*k,cy-5*T.sc*k,el);
  const f2=sDraft.features.find(x=>x.type==='stamp'),moved=[+(inch(f2.x)-x).toFixed(2),+(inch(f2.y)-y).toFixed(2)];
  /* Перетащить за стекло — штамп остаётся где был. */
  const el2=document.querySelector('#shapeLivePreview .shape-temper-stamp[data-stamp-id]'),r2=el2.getBoundingClientRect();
  ev('pointerdown',r2.left+r2.width/2,r2.top+r2.height/2,el2);ev('pointermove',r2.left-2000,r2.top,el2);ev('pointerup',r2.left-2000,r2.top,el2);
  const f3=sDraft.features.find(x=>x.type==='stamp');
  const D=shapeDrawnPreviewTransform(shapeProdDxfDrawResult(),shapeProdDxfDrawExtra());
  return {inside,frame,moved,kept:f3.x===f2.x&&f3.y===f2.y,sameFrame:D.sc===T.sc&&D.x0===T.x0};
 }),{inside:true,frame:'none',moved:[-10,5],kept:true,sameFrame:true});
 /* Владелец, 26.11.2026: на печатном листе DXF штамп получал «ужасную»
    обводку — общее правило листа обводило всё, кроме текста. */
 eq('штамп на печатном листе без рамки, подложка белая, буквы без обводки',await t.p.evaluate(()=>{
  dxTri();addShapeFeature('stamp');sView='production';render();
  const svg=document.querySelector('#shapeLivePreview .shape-temper-stamp[data-stamp-id]').ownerSVGElement.cloneNode(true);
  const sheet=document.createElement('div');sheet.className='print-shape-sheet dw-w-line';sheet.style.setProperty('--dw-line-w','3px');
  sheet.innerHTML='<div class="sheet-field"></div>';sheet.firstChild.appendChild(svg);document.body.appendChild(sheet);
  const cs=getComputedStyle(svg.querySelector('.shape-temper-stamp rect')),tx=getComputedStyle(svg.querySelector('.shape-temper-stamp text'));
  const out=[cs.stroke,cs.fill!=='none',tx.stroke];sheet.remove();return out;
 }),['none',true,'none']);

 eq('подписи DXF тянутся и в дюймах, и в мм; кнопка мм возвращается после Cutting DXF',await t.p.evaluate(()=>{
  dxTri();setShapeMetricDetail(false);sView='production';render();
  const items=()=>document.querySelectorAll('#shapeLivePreview .shape-layout-item[data-layout-key]').length;
  const btn=()=>{const b=document.querySelector('.shape-metric-toggle');return (b.disabled?'off':'on')+(b.classList.contains('on')?'+mm':'');};
  const inch=items()>0;setShapeMetricDetail(true);const mm=items()>0;
  setShapeView('cutting');const cut=btn();setShapeView('production');const back=btn();
  const tabOn=document.querySelector('.shape-view-tabs [data-shape-view="production"]').classList.contains('on');
  setShapeMetricDetail(false);return {inch,mm,cut,back,tabOn};
 }),{inch:true,mm:true,cut:'off',back:'on+mm',tabOn:true});
 /* Владелец, 02.12.2026: «клемы и отверстия на фигуру добавить смогу?» — клик
    точно по линии DXF при + Clamp ничего не ставил: его забирал выбор кромки. */
 eq('DXF: + Clamp и клик мышкой точно по линии ставит клему; без установки клик по линии выбирает кромку',await (async()=>{
  await t.p.evaluate(()=>{dxTri();sView='production';sManufacturingPlace=null;shapeProdSetDxfEdge('seg1');render();});
  const at=()=>t.p.evaluate(()=>{const svg=document.querySelector('#shapeLivePreview svg'),T=shapeProdDxfTransform(),e=ShapeModule.dxfEdges(sDraft)[1],m=ShapeModule.dxfEdgePointAt(e,40),q=svg.createSVGPoint();q.x=T.X(m[0]);q.y=T.Y(m[1]);svg.scrollIntoView({block:'center'});const s=q.matrixTransform(svg.getScreenCTM());return [s.x,s.y];});
  let c=await at();await t.p.mouse.click(c[0],c[1]);const picked=await t.p.evaluate(()=>shapeProdSelectedEdgeId);
  await t.p.evaluate(()=>shapeStartManufacturingPlacement('clamp'));c=await at();await t.p.mouse.click(c[0],c[1]);
  return t.p.evaluate(picked=>({picked,items:sDraft.manufacturingItems.map(i=>[i.type,i.edgeId,Math.abs(i.distance-40)<=.5])}),picked);
 })(),{picked:'seg2',items:[['clamp','seg2',true]]});
 /* E1 плана 15.12 (заметка 88645): колонка Allowance в Per-edge exceptions видна без уменьшения экрана —
    кнопки обработки переносятся, таблица не шире своей панели. */
 eq('E1: Per-edge exceptions при 1440 — Allowance каждой кромки внутри панели, кнопки переносятся',await (async()=>{
  await t.p.setViewportSize({width:1440,height:900});
  return t.p.evaluate(()=>{dxTri();sView='production';sEdgeworkOpen=true;shapeProdExceptionsOpen=true;render();
   const box=document.querySelector('.shape-prod-exceptions').getBoundingClientRect(),head=[...document.querySelectorAll('.shape-prod-seg-head span')].pop().getBoundingClientRect();
   const allow=[...document.querySelectorAll('.shape-prod-seg-row .shape-prod-allow')].map(x=>x.getBoundingClientRect());
   const inside=r=>r.width>0&&r.left>=box.left-.5&&r.right<=box.right+.5;
   const r={rows:allow.length,head:inside(head),allow:allow.every(inside)};shapeProdExceptionsOpen=false;sEdgeworkOpen=false;render();return r;});
 })(),{rows:3,head:true,allow:true});

 eq('карточка отверстия у DXF и 2D sketch: у ряда из 3 и из 5 и у пары — один C-C, у тройки — вертикальный и горизонтальный, как у обычной фигуры',await (async()=>{
  const t2=await page(undefined,{width:1500,height:950}),r=await t2.p.evaluate(()=>{window.alert=()=>{};const out={};
   ['dxf','smart'].forEach(kind=>{cancelShapeEdit();tab='configurators';openShapeNew(kind==='dxf'?'rectangle':'smart');sDraft.w='40';sDraft.h='30';sDraft.thickness='6';
    if(kind==='dxf'){const SK=ShapeSketch,S=SK.empty(),ids=[[0,0],[40,0],[40,30],[0,30]].map(q=>SK.addPt(S,q[0],q[1]).id);ids.forEach((id,i)=>SK.addSide(S,id,ids[(i+1)%4]));shapeSketchSave(S);}
    out[kind]=[{count:3,row:true,spacing:4},{count:5,row:true,spacing:4},{count:2,spacing:4},{count:3,verticalSpacing:3,horizontalSpacing:3},{}].map(o=>{
     sDraft.manufacturingItems=[shapeNormalizeManufacturingItem(Object.assign({id:'mi-r',type:'hole',diameter:'1/2',x:8,y:8},o))];sManufacturingSelected='mi-r';sManufacturingOpen=true;
     const d=document.createElement('div');d.innerHTML=shapeMarksBodyHTML();return [...d.querySelectorAll('.shape-dim-control>span')].map(e=>e.textContent).slice(2).join(' + ');});});
   return out;});await t2.c.close();return r;
 })(),{dxf:['C-C','C-C','C-C','Vertical C-C + Horizontal C-C',''],smart:['C-C','C-C','C-C','Vertical C-C + Horizontal C-C','']});
};
