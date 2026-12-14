/* =====================================================================
   erp/views/shape-muntin-ui · секция «Muntin bar» в окне Shape (Fabrication)
   Поля раскладки: профиль и цвет, стороны, камера у тройного юнита, Grid / Prairie, число баров, зазоры, оси баров,
   список резки баров, деления и цена. Чертёж раскладки и её размеры — erp/views/shape-muntin-drawing-ui.
   Вынесено из view/sales/shape-ui 14.12.2026 без смены поведения.
   IN : фигура в редакторе (sDraft.muntin); shapeMuntinGeoForDraft, shapeMuntinPruneDims (shape-muntin-drawing-ui);
        профили и расчёт баров (modules/muntin); ставка и способ счёта (erp/sales)
   OUT: shapeMuntinEditor — секция; shapeMuntinDef — раскладка фигуры, если включена (нужна чертежу);
        shapeMuntinPriceText — деления и цена; sMuntinOpen — раскрыта ли секция
   ===================================================================== */

/* Раскладка изделия: включение, профиль, стороны, бары, посадка на стекле и
   раскрой. Живёт в форме, потому что makeup стоит в десятке строк, а бар — на
   одном стекле; цена при этом обычная услуга строки. */
function shapeMuntinDef(){
  var m=sDraft&&sDraft.muntin;
  return m&&m.enabled?m:null;
}
function shapeMuntinEditor(){
  if(!sDraft)return '';
  var m=shapeMuntinDef();
  var title=`<span><b>Muntin bar</b><small>bar inside the sealed unit</small></span>`;
  var action=m?'Remove muntin bar':'Add muntin bar';
  var toggle=`<button type='button' class='shape-muntin-action${m?' remove':''}' title='${action}' aria-label='${action}'`
    +` ${onAct('click',setShapeMuntinEnabled,!m)}>${m?'−':'+'}</button>`;
  if(!m)return `<div class='shape-subsection shape-accordion shape-muntin-editor'><div class='shape-muntin-heading'>`
    +`<div class='shape-accordion-head'>${title}</div>${toggle}</div></div>`;

  var bar=muntinProductOf(m),got=shapeMuntinGeoForDraft(),g=got&&got.geo;
  var P=got?normalizeMuntinModel(got.def.muntin).production:null;
  /* Цена считается из делений. Здесь она прайсовая: скидку дают в строке
     заказа, а форма общая на много заказов и своей цены не имеет. */
  var money=shapeMuntinPriceText(m);

  function option(value,on,text){return `<option value='${value}' ${on?'selected':''}>${text}</option>`;}
  function pick(cls,label,key,options,selectAttr){
    return `<label class='shape-muntin-field ${cls}'><span>${label}</span>`
      +`<select ${selectAttr||''}${onAct('change',setShapeMuntinSetup,key,EL_VALUE)}>${options}</select></label>`;
  }
  /* Поле размера: пусто — расчётное значение серым. */
  function field(key,label,auto){
    var v=m[key]==null?'':String(m[key]),placeholder=auto==null?'—':dimIn(auto);
    return `<label class='shape-muntin-field num'><span>${label}</span><input value='${esc(v)}'`
      +` placeholder='${esc(placeholder)}' ${onAct('change',setShapeMuntinSetup,key,EL_VALUE)}></label>`;
  }
  function barCount(label,key){
    var options='';
    for(var i=0;i<=12;i++)options+=option(i,i===m[key],i);
    return pick('num',label,key,options);
  }
  function profilePick(){
    var options=muntinChoices(m).map(function(x){return option(esc(x.id),x.id===m.productId,esc(x.label));}).join('');
    return pick('pick','Profile / colour','productId',options);
  }
  /* Стороны выбирают списком, как профиль: галочка «развернуть» не говорит,
     что окажется снаружи, а список называет обе стороны прямо. */
  function sidesPick(){
    if(bar.exteriorColor===bar.interiorColor)return '';
    var ext=esc(bar.exteriorColor),int=esc(bar.interiorColor);
    return pick('pick','Sides','flipped',
      option('0',!m.flipped,`${ext} ext · ${int} int`)+option('1',m.flipped,`${int} ext · ${ext} int`));
  }
  var chooseCavity=shapeEditorLites().length>2;
  function cavityPick(){
    if(!chooseCavity)return '';
    var options=option('',m.cavityIndex==null,'Select cavity')
      +option('0',m.cavityIndex===0,'Cavity 1 — exterior')
      +option('1',m.cavityIndex===1,'Cavity 2 — interior');
    return pick('pick','Muntin cavity','cavityIndex',options,`class='shape-muntin-cavity' `);
  }
  function layoutPick(){
    return pick('num','Layout','layout',option('grid',!m.fromEdge,'Grid')+option('prairie',m.fromEdge,'Prairie'));
  }
  /* Оси баров: V1, V2… или H1, H2…; пусто — место по расчёту. */
  function axes(kind,count,current,auto){
    if(!count)return '';
    var letter=kind==='vertical'?'V':'H',rows='';
    for(var i=0;i<count;i++){
      var v=(current||[])[i]==null?'':String((current||[])[i]);
      var placeholder=auto&&auto[i]!=null?dimIn(auto[i]):'—';
      rows+=`<label><span>${letter}${i+1}</span><input value='${esc(v)}' placeholder='${esc(placeholder)}'`
        +` ${onAct('change',setShapeMuntinPosition,kind,i,EL_VALUE)}></label>`;
    }
    return `<div class='shape-muntin-axis'><b>${kind==='vertical'?'Vertical axes':'Horizontal axes'}</b>${rows}</div>`;
  }
  function cutList(){
    if(!(got&&got.result&&got.result.valid))return '';
    var cutOf=function(letter){return function(s){return {id:muntinSegId(letter,s),len:s.cut};};};
    var segs=(g.verticalSegments||[]).map(cutOf('V')).concat((g.horizontalSegments||[]).map(cutOf('H')));
    var rows=segs.map(function(s){return `<span><i>${esc(s.id)}</i>${esc(dimIn(s.len))}</span>`;}).join('');
    return `<div class='shape-muntin-cut'><b>Bar cut list</b>${rows||`<span>no segments</span>`}
        <small>Total ${esc(dimIn(got.result.totalLengthIn))} · ${got.result.count} pcs</small></div>`;
  }
  function fitWarning(){
    if(!m.fromEdge||got)return '';
    return `<small class='shape-muntin-note' style='color:var(--danger)'>From edge does not fit this glass</small>`;
  }
  function resetButton(){
    var ownAxis=(m.vertical||[]).concat(m.horizontal||[]).some(function(x){return String(x||'').trim();});
    if(!(ownAxis||m.edgeInsetX||m.edgeInsetY||m.endClearance||m.edgeMode))return '';
    return `<button type='button' class='sm shape-muntin-reset' ${onAct('click',resetShapeMuntinPositions)}>Back to defaults</button>`;
  }
  function body(){
    var bars=m.fromEdge?field('fromEdge','From edge',null):`${barCount('Vertical','verticalBars')}
      ${barCount('Horizontal','horizontalBars')}`;
    var axisFields=m.fromEdge?''
      :axes('vertical',m.verticalBars,m.vertical,g?(g.v||[]):[])+axes('horizontal',m.horizontalBars,m.horizontal,g?(g.h||[]):[]);
    return `<div class='shape-muntin-row'>
      ${profilePick()}
      ${sidesPick()}${cavityPick()}
      ${layoutPick()}
      ${bars}
      <div class='shape-muntin-field out'><span>Sections</span><b>${money.sections}</b></div>
      <div class='shape-muntin-field out price'><span>Price</span><b>${esc(money.price)}</b></div>
    </div>
    ${fitWarning()}
    <small class='shape-muntin-note'>drawing dimensions are clear sizes, measured from the gap${money.hint?' · '+esc(money.hint):''}</small>
    <div class='shape-muntin-tune'>
      <div class='shape-muntin-axis gaps'><b>Gaps</b>
        ${field('edgeInsetX','Gap X',P?P.edgeInsetX:null)}
        ${field('edgeInsetY','Gap Y',P?P.edgeInsetY:null)}
        ${field('endClearance','End clr',P?P.endClearance:null)}</div>
      ${axisFields}
      ${resetButton()}
    </div>
    ${cutList()}`;
  }
  /* Строка состояния в шапке: раскладка, деления, цена, камера. */
  function summary(){
    var layout=m.fromEdge?'Prairie '+dimIn(fabParseDimStrict(m.fromEdge).v):m.verticalBars+'×'+m.horizontalBars;
    var cavity=m.cavityIndex===0?'Cavity 1 — exterior':m.cavityIndex===1?'Cavity 2 — interior':'Select cavity';
    return `<span data-raw>${esc(layout)}</span> · <span data-raw>${esc(money.sections)}</span> sections`
      +` · <span data-raw>${esc(money.price)}</span>`+(chooseCavity?' · '+cavity:'');
  }
  /* Секция сворачивается, как «Lites of the unit» и «Edge processing»: в левой
     колонке 406 px, и развёрнутая настройка занимала бы её целиком. */
  var head=`<button type='button' class='shape-accordion-head' aria-expanded='${sMuntinOpen}' aria-controls='shapeMuntinBody'`
    +` ${onAct('click',toggleShapeMuntinSection)}>${title}<span class='shape-accordion-state'>${summary()}</span>`
    +`<span class='shape-muntin-chevron' aria-hidden='true'>${sMuntinOpen?'⌃':'⌄'}</span></button>`;
  var open=sMuntinOpen?`<div id='shapeMuntinBody' class='shape-accordion-body'>${body()}</div>`:'';
  return `<div class='shape-subsection shape-accordion shape-muntin-editor on'>`
    +`<div class='shape-muntin-heading'>${head}${toggle}</div>${open}</div>`;
}
/* Деления и цена нужны и в шапке секции, и в самой строке — считаем один раз. */
/* Цена раскладки на форме — по «Count by» работы Muntin и цене профиля (12.12.2026). */
function shapeMuntinPriceText(m){
  var sections=(m.verticalBars+1)*(m.horizontalBars+1);
  /* В заказе — способ этой строки: сохранённая держит свой (salesMuntinLineBy). */
  var line=typeof salesSheetLineOf==='function'?salesSheetLineOf(sDraft):null;
  var by=line?salesMuntinLineBy(line):typeof salesMuntinCountBy==='function'?salesMuntinCountBy():'sections';
  var qty=typeof salesMuntinQtyOf==='function'?salesMuntinQtyOf(Object.assign({enabled:true},m),sDraft,by):sections;
  /* Ставка — та же, что у строки заказа: прайс клиента → профиль → Works, у сохранённой — записанная.
     Откуда ставка, salesMuntinCatalogRate оставляет в salesRateFrom: прочитать сразу и очистить. */
  var order=salesSheetOrder(),rate=salesMuntinCatalogRate(order,line,m);
  var from=salesRateFrom&&salesRateFrom.list||'';
  salesRateFrom=null;
  if(line)rate=salesChargePricingState(line,{key:'MUNTIN:section',catalogRate:rate,from:from},order).effectiveRate;
  var cur=(typeof soDraft!=='undefined'&&soDraft&&soDraft.currency)||'CAD';
  return {sections:sections,
    price:rate==null?'—':(qty*rate).toFixed(2)+' '+cur,
    hint:rate==null?'':qty+(by==='length'?' ft':'')+' × '+Number(rate).toFixed(2)+' '+cur};
}
var sMuntinOpen=false;
function toggleShapeMuntinSection(){
  if(!shapeMuntinDef())return;
  sMuntinOpen=!sMuntinOpen;
  render();
}
function setShapeMuntinEnabled(on){
  sDraft.muntin=shapeNormalizeMuntin(on?Object.assign({},sDraft.muntin||{},{enabled:true}):{});
  sMuntinOpen=!!on;
  shapeMuntinPruneDims();
  render();
}
function setShapeMuntinSetup(key,value){
  var m=Object.assign({},sDraft.muntin||{});
  if(!m.enabled)return render();
  var t=String(value==null?'':value).trim();
  if(key==='cavityIndex'){
    if(t==='0'||t==='1')m.cavityIndex=+t;else delete m.cavityIndex;
  }else if(key==='flipped'){
    m.flipped=t==='1'||t==='true';
  }else if(key==='productId'||key==='verticalBars'||key==='horizontalBars'){
    m[key]=t;
  }else if(key==='layout'){
    if(t==='prairie')m.fromEdge=m.fromEdge||'8';else delete m.fromEdge;
  }else if(key==='edgeMode'){
    if(t==='axis')m.edgeMode='axis';else delete m.edgeMode;
  }else{
    /* Мусор не принимаем: пустое поле возвращает заводское значение. */
    if(t&&!fabParseDimStrict(t).ok)return render();
    if(t)m[key]=t;
    else if(key==='fromEdge')return render();
    else delete m[key];
  }
  sDraft.muntin=shapeNormalizeMuntin(m);
  shapeMuntinPruneDims();
  render();
}
function setShapeMuntinPosition(kind,i,value){
  var m=Object.assign({},sDraft.muntin||{});
  if(!m.enabled)return render();
  var key=kind==='vertical'?'vertical':'horizontal';
  var list=(m[key]||[]).slice(),t=String(value==null?'':value).trim();
  if(t&&!fabParseDimStrict(t).ok)return render();
  list[i]=t;
  while(list.length&&!String(list[list.length-1]||'').trim())list.pop();
  m[key]=list;
  sDraft.muntin=shapeNormalizeMuntin(m);
  render();
}
/* Back to defaults: свои оси и зазоры уходят, выбор раскладки остаётся. */
function resetShapeMuntinPositions(){
  var m=sDraft.muntin;if(!m||!m.enabled)return;
  sDraft.muntin=shapeNormalizeMuntin({enabled:true,productId:m.productId,bar:m.bar,
    verticalBars:m.verticalBars,horizontalBars:m.horizontalBars,flipped:m.flipped,
    cavityIndex:m.cavityIndex,fromEdge:m.fromEdge});
  render();
}
