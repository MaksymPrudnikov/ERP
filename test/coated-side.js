/* Coated side — обработанная грань стекла по логике WINDOW/IGDB (владелец, 21.12.2026: «следовать логике WINDOW»,
   «чтобы не писать каждый раз код»). Поле в карточке стекла включает сторону в Sales, на листе чертежа,
   стикере, маршруте и в описании Makeup; Low-E и Reflective — как были. Tinted и Patterned — разделы Type
   по Substrate. Деньги, рез и станции стороны не читают. */
module.exports=async function({page,eq}){
 console.log('coated side');
 const t=await page(undefined,{width:1500,height:1000});
 const run=fn=>t.p.evaluate(fn).catch(e=>({error:String(e.message).split('\n')[0]}));
 await run(()=>{
  /* Rain Glass 4 mm — копия прозрачного 4 мм: Substrate patterned, без покрытия. */
  window.csRain=(side,allowed)=>{
   const base=DB.glassProduct.find(g=>g.code==='4FLOATGLASS'),id=glassProductId('4RAIN');
   DB.glassProduct=DB.glassProduct.filter(g=>g.id!==id);
   DB.glassProduct.push(normalizeGlassProduct(Object.assign(JSON.parse(JSON.stringify(base)),{id,code:'4RAIN',name:'Rain Glass 4mm',shortName:'',substrate:'patterned',allowedSurfaces:allowed||[],optics:Object.assign({},base.optics,{coatedSide:side||null})})));
   normalizeMasterData();return glassProductById(id);
  };
  window.csNew=unit=>{tab='sales';salesOrderNew('order');salesSetUnitType(unit||'double');soOpenSectionKey='lite-0';render();return salesCurrentMakeup();};
  window.csTypes=i=>{const el=document.querySelectorAll('details.mu-lite')[i||0];const s=[...el.querySelectorAll('select')].find(x=>[...x.options].some(o=>o.value==='lowe'));return {value:s.value,options:[...s.options].map(o=>o.value)};};
 });

 eq('карточка стекла: Coated side из IGDB видно (LoE 180 — back), Save пишет его в оптику, остальная оптика и Allowed surfaces те же',await run(()=>{
  const loe=glassProductById('GL-4Q180');csRain(0);
  tab='masterdata';mdTab='materials';mdMatSelect('glass','glassProduct');mdGlassEdit('GL-4Q180');render();
  const shown=document.getElementById('md_coatedside').selectedOptions[0].textContent;mdGlassCancel();
  mdGlassEdit('GL-4RAIN');render();const before=JSON.stringify(glassProductById('GL-4RAIN').optics);
  document.getElementById('md_coatedside').value='2';document.getElementById('md_surfaces').value='2,3';mdGlassSave();
  const g=glassProductById('GL-4RAIN'),o=JSON.parse(before);o.coatedSide=2;
  return {igdb:loe.optics.coatedSide,shown,saved:glassCoatedSide(g),optics:JSON.stringify(g.optics)===JSON.stringify(o),allowed:g.allowedSurfaces};
 }),{igdb:2,shown:'back',saved:2,optics:true,allowed:[2,3]});

 eq('Sales: раздел Patterned появился сам, в нём только паттерн; Uncoated без него; сторона по Allowed surfaces — #2 снаружи, #3 внутри',await run(()=>{
  const m=csNew('double');salesPaneSetManufacturer(0,'Cardinal');salesPaneSetThickness(0,4);salesPaneSetVisionType(0,'uncoated');
  const plain=salesGlassCandidates(m.panes[0]).map(g=>g.code);
  salesPaneSetVisionType(0,'patterned');salesPaneSetManufacturer(1,'Cardinal');salesPaneSetThickness(1,4);salesPaneSetVisionType(1,'patterned');render();
  const L=document.querySelectorAll('details.mu-lite');
  return {types:csTypes(0).options,value:csTypes(0).value,plainHasRain:plain.includes('4RAIN'),list:salesGlassCandidates(m.panes[0]).map(g=>g.code),
   stored:m.panes[0].visionType,glass:m.panes[0].glassProductId,sides:[m.panes[0].coatingSurface,m.panes[1].coatingSurface],
   row:!!L[0].querySelector('[data-coated-side] .mu-surface-buttons'),on:L[0].querySelector('[data-coated-side] button.on').textContent,head:salesPaneProductSummary(m.panes[0],0)};
 }),{types:['uncoated','patterned','lowe','reflective','frit'],value:'patterned',plainHasRain:false,list:['4RAIN'],stored:'uncoated',glass:'GL-4RAIN',sides:[2,3],row:true,on:'#2',head:'4RAIN · #2'});

 eq('сторона по умолчанию без Allowed surfaces — по IGDB, как в WINDOW без переворота: back — вторая грань лайта (#2, #4), front — первая (#1, #3); выбор кнопкой держится',await run(()=>{
  csRain(2);const m=csNew('double');[0,1].forEach(i=>{salesPaneSetManufacturer(i,'Cardinal');salesPaneSetThickness(i,4);salesPaneSetVisionType(i,'patterned');});
  const back=[m.panes[0].coatingSurface,m.panes[1].coatingSurface];
  csRain(1);const n=csNew('double');[0,1].forEach(i=>{salesPaneSetManufacturer(i,'Cardinal');salesPaneSetThickness(i,4);salesPaneSetVisionType(i,'patterned');});
  const front=[n.panes[0].coatingSurface,n.panes[1].coatingSurface];
  salesPaneSetCoatingSurface(0,2);salesPaneSetThickness(0,4);
  return {back,front,kept:n.panes[0].coatingSurface};
 }),{back:[2,4],front:[1,3],kept:2});

 eq('цех видит сторону: лист чертежа (штриховка грани и «4RAIN #3»), стикер, маршрут, описание Makeup, Batches; станций не прибавилось',await run(()=>{
  csRain(2,[2,3]);const m=csNew('double');salesPaneSetManufacturer(1,'Cardinal');salesPaneSetThickness(1,4);salesPaneSetVisionType(1,'patterned');
  const l=soDraft.lines[0];l.width16=30*16;l.height16=40*16;l.qty=1;salesEnsureLineShape(l);
  const el=document.createElement('div');el.innerHTML=salesSheetMakeupHTML(m,null);
  const tr=salesRouteSurfaceTreatments(m.panes[1],1),route=salesPrintRoute(l,soDraft).lites.map(x=>x.stations.map(s=>s.code).join('>'));
  const out={sheet:salesSheetPaneText(m.panes[1],1),face:el.querySelectorAll('.mk-pane')[1].className.includes('coat-out'),sticker:stkGlassInfo(m.panes[1],1).surface,
   treat:tr.map(x=>x.kind+' '+x.where),doc:docMakeupFullLines(m).find(x=>x.startsWith('Lite 2')).includes('coated side #3'),batch:salesCoatingSurfaceOf(m.panes[1],1)};
  csRain(0);out.plain={treat:salesRouteSurfaceTreatments(m.panes[1],1).length,sticker:stkGlassInfo(m.panes[1],1).surface,sameRoute:JSON.stringify(salesPrintRoute(l,soDraft).lites.map(x=>x.stations.map(s=>s.code).join('>')))===JSON.stringify(route)};
  return out;
 }),{sheet:'4RAIN #3',face:true,sticker:'#3',treat:['coating #3'],doc:true,batch:3,plain:{treat:0,sticker:'',sameRoute:true}});

 eq('деньги не меняются: строки цены одинаковы со стороной и без; Low-E как было — Type, ряд Selected Coating и On Surface, сторона #2',await run(()=>{
  csRain(2,[2,3]);const m=csNew('double');salesPaneSetManufacturer(1,'Cardinal');salesPaneSetThickness(1,4);salesPaneSetVisionType(1,'patterned');
  const l=soDraft.lines[0];l.width16=30*16;l.height16=40*16;l.qty=2;salesEnsureLineShape(l);
  const rows=()=>JSON.stringify(salesLineChargeRowsRaw(l,undefined,soDraft));const a=rows();csRain(0);const b=rows();
  salesPaneSetManufacturer(0,'Cardinal');salesPaneSetThickness(0,4);salesPaneSetVisionType(0,'lowe');salesPaneSetProduct(0,'GL-4Q180');render();
  const L=document.querySelectorAll('details.mu-lite')[0];
  return {money:a===b,type:csTypes(0).value,coatingRow:!!L.querySelector('.mu-second-row select'),sideOnly:!!L.querySelector('[data-coated-side]'),side:salesCurrentMakeup().panes[0].coatingSurface,head:salesPaneProductSummary(salesCurrentMakeup().panes[0],0)};
 }),{money:true,type:'lowe',coatingRow:true,sideOnly:false,side:2,head:'4Q180 · Low-E · #2 · FT'});

 eq('без Coated side и у фрита стороны нет: Uncoated не спрашивает, Frit на паттерне — только своя Frit Surface',await run(()=>{
  csRain(2);const m=csNew('single');salesPaneSetManufacturer(0,'Cardinal');salesPaneSetThickness(0,4);salesPaneSetVisionType(0,'uncoated');render();
  const plain={row:!!document.querySelector('[data-coated-side]'),side:m.panes[0].coatingSurface,treat:salesRouteSurfaceTreatments(m.panes[0],0).length};
  salesPaneSetVisionType(0,'frit');salesPaneSetProduct(0,'GL-4RAIN');render();
  return {plain,frit:{row:!!document.querySelector('[data-coated-side]'),kinds:salesRouteSurfaceTreatments(m.panes[0],0).map(x=>x.kind)}};
 }),{plain:{row:false,side:null,treat:0},frit:{row:false,kinds:['frit']}});

 eq('ламинат: плита из паттерна спрашивает сторону (наружу #1 или к плёнке), маршрут и подпись — «side #1»; без Coated side — нет',await run(()=>{
  csRain(2);const m=csNew('single');salesSetPaneCategory(0,'laminated');salesPaneSetLamPly(0,'outer','manufacturer','Cardinal');salesPaneSetLamPly(0,'outer','thicknessMm','4');salesPaneSetLamPlyProduct(0,'outer','GL-4RAIN');render();
  const p=salesCurrentMakeup().panes[0],ply=document.querySelector('[data-lam-ply="outer"]');
  const out={row:!!ply.querySelector('[data-coated-side] [data-lam-coating="outside"]'),treat:salesRouteSurfaceTreatments(p,0,'outer').map(x=>x.kind+' '+x.where),summary:salesPaneProductSummary(p,0).includes('side #1'),doc:docMakeupFullLines(salesCurrentMakeup())[0].includes('coated side #1')};
  salesPaneSetLamPlyCoatingPosition(0,'outer','in_film');out.film=salesRouteSurfaceTreatments(p,0,'outer').map(x=>x.where);
  csRain(0);render();out.plain={row:!!document.querySelector('[data-lam-ply="outer"] [data-coated-side]'),treat:salesRouteSurfaceTreatments(p,0,'outer').length};
  return out;
 }),{row:true,treat:['coating #1'],summary:true,doc:true,film:['Into film'],plain:{row:false,treat:0}});

 eq('без ошибок страницы',t.errs,[]);
};
