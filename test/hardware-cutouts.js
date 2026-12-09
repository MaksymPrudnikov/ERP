/* Библиотека вырезов фурнитуры (09.12.2026, владелец: «как в Smart glass»): модели CRL по листам — вид выреза и числа как
   на листе, производитель, ссылка; + Hinge открывает библиотеку, клик по модели и по кромке ставит метку с вырезом снимком;
   правка в Template — только этот заказ; ⧉ — новая модель, старое имя нельзя; вырез на чертеже, рез (Cutting Shape) тот же;
   Master Data показывает вырез. Нажатие — как у человека, 90 мс. */
module.exports=async function({page,eq}){
 console.log('hardware cutouts');const t=await page(undefined,{width:1920,height:990}),p=t.p;
 const press=async(x,y)=>{await p.mouse.move(x,y,{steps:3});await p.mouse.down();await p.waitForTimeout(90);await p.mouse.up();await p.waitForTimeout(200);};
 const at=async sel=>{const b=await p.locator(sel).first().boundingBox();return [b.x+b.width/2,b.y+b.height/2];};
 eq('заводские шаблоны CRL: 28 петель и PH20 с вырезами, числа как на листах; ссылка CRL; вид · вариант — отдельные модели',await p.evaluate(()=>{
  const m=id=>hardwareModelById(id)||{},c=id=>JSON.stringify(m(id).cutout);
  return {withCut:DB.hardwareModel.filter(x=>x.cutout).length,gen037:c('hw-hinge-gen037'),tight:m('hw-hinge-gen074-t').name,vieRect:c('hw-hinge-vie037-r'),fixed:c('hw-hinge-vie092-f'),
   ph20:m('hw-patch-ph20').cutout&&m('hw-patch-ph20').cutout.type,maker:m('hw-hinge-gen037').maker,link:/^https:\/\/www\.crlaurence\.com\/.+\/p\/GEN037CH$/.test(m('hw-hinge-gen037').link),oldNameOnly:!m('hw-hinge-vienna-180').cutout};
 }),{withCut:29,gen037:'{"type":"notch","corners":"holes","depth":1.75,"length":2.5,"hole":0.625,"toCentre":1.5,"centres":2.25}',tight:'GEN074 · Tight',
   vieRect:'{"type":"notch","corners":"radius","depth":1.8125,"length":3,"r":0.25}',fixed:'{"type":"holes","count":2,"hole":0.625,"toCentre":1.4375,"centres":2.0625}',ph20:'patch',maker:'CRL',link:true,oldNameOnly:true});
 await p.evaluate(()=>{tab='configurators';openShapeNew('rectangle');sDraft.w='50';sDraft.h='60';sDraft.manufacturingItems=[];sDraft=normalizeShapeDef(sDraft);sView='production';render();});
 await press(...(await at('text=Fabrication')));
 eq('мышью: + Hinge — библиотека (поиск, производитель, ✎ New, ⧉ Copy, × одной высоты); gen037 — одна плитка; выбрал — ⧉ Copy копирует её; клик по кромке — метка GEN037 с вырезом на чертеже',await (async()=>{
  await press(...(await at('.shape-mi-toolbar button:has-text("+ Hinge")')));
  const heights=await p.evaluate(()=>[...new Set([...document.querySelectorAll('.shape-hw-head > *')].map(e=>Math.round(e.getBoundingClientRect().height)))]);
  /* ⧉ Copy в шапке — только для выбранной модели: без выбора выключена, у плиток своей кнопки нет. */
  const copyOff=await p.evaluate(()=>[document.querySelector('.shape-hw-head .shape-hw-copy').disabled,document.querySelectorAll('.shape-hw-tile .shape-hw-copy').length]);
  await p.locator('.shape-hw-head input').fill('gen037');await p.waitForTimeout(150);const found=await p.locator('.shape-hw-tile').count();
  await press(...(await at('.shape-hw-tile[data-hw-model="hw-hinge-gen037"]')));
  const copyOn=await p.evaluate(()=>[!document.querySelector('.shape-hw-head .shape-hw-copy').disabled,!!document.querySelector('.shape-hw-tile.sel[data-hw-model="hw-hinge-gen037"]')]);
  await press(...(await at('.shape-hw-head .shape-hw-copy')));const copyWin=await p.evaluate(()=>!!sHwModal&&sHwModal.mode==='copy'&&sHwModal.id==='hw-hinge-gen037');
  /* Окно появляется с анимацией — нажимаем, когда встало, как человек. */
  await p.waitForTimeout(300);await press(...(await at('.shape-hw-modal-foot button:has-text("Cancel")')));
  const pt=await p.evaluate(()=>{const T=shapeDrawnPreviewTransform(shapeDraftResult()),s=document.querySelector('#shapeLivePreview svg'),q=shapeAt(T,[T.b.minX,T.b.maxY-14]),pp=s.createSVGPoint();pp.x=q[0];pp.y=q[1];const w=pp.matrixTransform(s.getScreenCTM());return [w.x,w.y];});
  await press(pt[0],pt[1]);
  return p.evaluate(([heights,found,copyOff,copyOn,copyWin])=>{const it=sDraft.manufacturingItems[0];return {heights,found,item:it&&[it.edge,it.modelId,it.model,it.cut&&it.cut.type],onDrawing:document.querySelectorAll('#shapeLivePreview .shape-hw-cut').length,libClosed:!document.querySelector('.shape-hw-lib'),copy:[copyOff,copyOn,copyWin]};},[heights,found,copyOff,copyOn,copyWin]);
 })(),{heights:[34],found:1,item:['left','hw-hinge-gen037','GEN037','notch'],onDrawing:1,libClosed:true,copy:[[true,0],[true,true],true]});
 eq('Template: правка глубины — только этот заказ (жёлтое, в библиотеке 1 3/4), поле под курсором подсвечено на картинке; ↺ возвращает; рез не меняется',await (async()=>{
  await p.evaluate(()=>{sManufacturingSelected=sDraft.manufacturingItems[0].id;render();});await p.waitForTimeout(200);
  const cut0=await p.evaluate(()=>JSON.stringify(shapeDraftResult().points));
  await press(...(await at('.shape-hw-tpl input[data-hw-field="depth"]')));
  const lit=await p.evaluate(()=>!!document.querySelector('.shape-hw-tpl .shape-hw-pic text[fill="#0e9384"]'));
  const dep=p.locator('.shape-hw-tpl input[data-hw-field="depth"]');await dep.fill('1 7/8');await dep.press('Enter');await p.waitForTimeout(250);
  const after=await p.evaluate(()=>[sDraft.manufacturingItems[0].cut.depth,hardwareModelById('hw-hinge-gen037').cutout.depth,document.querySelectorAll('.shape-hw-fields label.chg').length]);
  const cutSame=await p.evaluate(c=>JSON.stringify(shapeDraftResult().points)===c,cut0);
  await press(...(await at('.shape-hw-acts button[title="Back to library"]')));
  return {lit,after,cutSame,back:await p.evaluate(()=>sDraft.manufacturingItems[0].cut.depth)};
 })(),{lit:true,after:[1.875,1.75,1],cutSame:true,back:1.75});
 eq('⧉ Save as new: имя GEN037 занято — Add выключена; новое имя — модель в библиотеке, метка на ней',await (async()=>{
  await press(...(await at('.shape-hw-acts button:has-text("Save as new")')));
  await p.locator('#shapeHwModalName').fill('GEN037');await p.waitForTimeout(120);const dup=await p.evaluate(()=>document.getElementById('shapeHwModalAdd').disabled);
  await p.locator('#shapeHwModalName').fill('GEN037 shop');await p.waitForTimeout(120);await press(...(await at('#shapeHwModalAdd')));
  return p.evaluate(dup=>{const m=hardwareModelByName('GEN037 shop','hinge');return {dup,added:!!m&&m.cutout.type,item:!!m&&sDraft.manufacturingItems[0].modelId===m.id};},dup);
 })(),{dup:true,added:'notch',item:true});
 eq('Master Data: у моделей — картинка выреза и Maker · Link; модель без чисел — name only',await p.evaluate(()=>{
  cancelShapeEdit();tab='masterdata';mdTab='hardware';render();
  const row=id=>document.querySelector('tr[data-md-row="hardwareModel:'+id+'"]');
  return {pic:!!row('hw-hinge-gen037').querySelector('.md-hw-cut svg'),maker:/CRL/.test(row('hw-hinge-gen037').textContent),nameOnly:/name only/.test(row('hw-hinge-vienna-180').textContent)};
 }),{pic:true,maker:true,nameOnly:true});
};
