/* =====================================================================
   erp/views/shape-hw-lib-ui · библиотека вырезов фурнитуры в Fabrication
   «+ Hinge / + Clamp / + Patch» открывает библиотеку моделей вида: поиск, производитель, картинка выреза у каждой; клик
   по модели — и по кромке стекла. В карточке метки — Template: картинка и числа выреза; правка — только этот заказ
   (жёлтое, наведи — число библиотеки), ↺ — вернуть, ⧉ — сохранить как новую модель, Print template — лист шаблона,
   когда он нужен. Окно New / Edit / Copy: имя (чужое нельзя), производитель, ссылка, вид выреза и его числа (свой —
   нарисовать в 2D sketch); поле, где курсор, подсвечено на картинке. Edit меняет модель справочника для новых меток;
   поставленные держат свою копию. Рез (Cutting Shape) вырез не меняет; Finished DXF спрашивает — без вырезов или с ними.
   IN : справочник фурнитуры (erp/masterdata/hardware), метки фигуры (sDraft.manufacturingItems), shape/hw-cutout,
        2D sketch (view/shape-sketch), печать листа (printSheet), QR (erp/production/qr)
   OUT: shapeHwLibOpen, shapeHwLibHTML (панель под кнопками), shapeHwTemplateHTML (блок карточки; «On the drawing: Name |
        Sizes» — shapeHwShowSet), shapeHwModalHTML
        (окно модели и окно DXF), shapeHwModalOpen (и для Master Data), shapeHwApplyModel (снимок выреза в метку),
        shapeHwItemCutSvg (контур на чертеже), shapeHwItemFrame (оси выреза метки — одни для чертежа и DXF),
        shapeHwCornerSide (длина углового по боковой кромке), shapeHwTemplateSheetHTML (лист шаблона), shapeHwDxfCuts /
        shapeHwDxfOpen / shapeHwGlassCuts (DXF с вырезами)
   Решения владельца 09.12.2026: минимум текста, подсказок нет — подсветка на картинке; кнопки шапки одной высоты; в
   плитке упрощённо; числа — как на листе CRL; копия модели с новым именем, старое имя нельзя; Maker — свой список.
   Copy и Edit — для выбранной модели, без выбора серые; модель правят прямо из библиотеки, без Master Data («падать в
   мастер дату для изменений» не надо). Шаблон печатают, только когда он нужен: петля во весь лист, QR маленький в шапке.
   ===================================================================== */
var sHwLib=null,sHwModal=null,sHwFocus=null,sHwDxf=null;
function shapeHwLibOpen(type){
  if(!hardwareKindIsKnown(type))return;
  sHwLib={type:type,q:'',maker:'',sel:''};sManufacturingPlace=null;render();
}
function shapeHwLibClose(){sHwLib=null;render();}
function shapeHwLibFind(v){if(!sHwLib)return;sHwLib.q=String(v||'');var g=document.getElementById('shapeHwLibGrid');if(g)g.innerHTML=shapeHwLibGridHTML();}
function shapeHwLibMaker(v){if(!sHwLib)return;sHwLib.maker=String(v||'');render();}
function shapeHwLibModels(){
  var q=sHwLib.q.trim().toLowerCase(),mk=sHwLib.maker;
  return hardwareModelsFor(sHwLib.type).filter(function(m){
    return (!mk||m.maker===mk)&&(!q||[m.name,m.series,m.maker].join(' ').toLowerCase().indexOf(q)>=0);
  });
}
function shapeHwLibGridHTML(){
  var list=shapeHwLibModels(),groups=[],by={};
  list.forEach(function(m){var g=m.series||'Other';if(!by[g]){by[g]=[];groups.push(g);}by[g].push(m);});
  if(!list.length)return `<div class='shape-hw-empty'>—</div>`;
  return groups.map(function(g){return `<div class='shape-hw-group'>${esc(g)}</div>`+by[g].map(shapeHwTileHTML).join('');}).join('');
}
function shapeHwTileHTML(m){
  /* Копия — одной кнопкой в шапке для выбранной модели (владелец: «выбрать, что используешь, и нажать копировать»). */
  return `<div class='shape-hw-tile${sHwLib&&sHwLib.sel===m.id?' sel':''}' role='button' tabindex='0' data-hw-model='${esc(m.id)}' ${onAct('click',shapeHwLibPick,String(m.id))}>
    <span class='shape-hw-tile-name'><b data-raw>${esc(m.name)}</b>${m.maker?`<small data-raw>${esc(m.maker)}</small>`:''}</span>
    ${m.cutout?shapeHwCutPictureSvg(m.cutout,{w:170,h:120,simple:true}).replace('<svg ','<svg style="width:100%;height:auto;display:block" '):`<span class='shape-hw-none'>—</span>`}</div>`;
}
/* Панель под кнопками меток. Поиск перерисовывает только сетку: поле не теряет фокус. */
function shapeHwLibHTML(){
  if(!sHwLib)return '';
  var makers=hardwareMakers();
  return `<div class='shape-hw-lib' data-hw-lib='${esc(sHwLib.type)}'>
    <div class='shape-hw-head'><input placeholder='Find' value='${esc(sHwLib.q)}' ${onAct('input',shapeHwLibFind,EL_VALUE)}>
      <select ${onAct('change',shapeHwLibMaker,EL_VALUE)}><option value=''>Any maker</option>${makers.map(function(k){return `<option value='${esc(k)}' ${k===sHwLib.maker?'selected':''} data-raw>${esc(k)}</option>`;}).join('')}</select>
      <button type='button' ${onAct('click',shapeHwModalOpen,'new','')}>+ New</button><button type='button' class='shape-hw-edit' ${sHwLib.sel?'':'disabled'} ${onAct('click',shapeHwLibEdit)}>✎ Edit</button><button type='button' class='shape-hw-copy' ${sHwLib.sel?'':'disabled'} ${onAct('click',shapeHwLibCopy)}>⧉ Copy</button><button type='button' title='Close' ${onAct('click',shapeHwLibClose)}>×</button></div>
    <div class='shape-hw-grid' id='shapeHwLibGrid'>${shapeHwLibGridHTML()}</div></div>`;
}
/* Модель выбрана в библиотеке: она выделена (⧉ Copy в шапке копирует её), дальше как обычно — клик по кромке. Библиотека
   закрывается, когда метка встала. */
function shapeHwLibPick(id){
  var row=hardwareModelById(id);if(!row||!sHwLib)return;
  var lib=sHwLib;shapeStartManufacturingPlacement(lib.type);sHwLib=lib;lib.sel=row.id;
  if(sManufacturingPlace&&sManufacturingPlace.type===lib.type)sManufacturingPlace.modelId=row.id;
  render();
}
function shapeHwLibCopy(){if(sHwLib&&sHwLib.sel)shapeHwModalOpen('copy',sHwLib.sel);}
function shapeHwLibEdit(){if(sHwLib&&sHwLib.sel)shapeHwModalOpen('edit',sHwLib.sel);}
/* Вырез для метки на стекле: без чертежа своего выреза — он живёт только в модели справочника. */
/* Свой вырез держит и свой 2D-чертёж: по нему карточка показывает его размеры и пересчитывает контур (shapeHwOwnDims). */
function shapeHwCutSnap(cut){return cut?shapeHwCutNormalize(cut,true):null;}
/* Снимок модели в метке: имя и вырез — как у справочника сейчас; дальше заказ живёт своей копией. */
function shapeHwApplyModel(item,row){
  if(!item||!row)return;
  item.modelId=row.id;item.model=row.name;item.modelShort=typeof hardwareModelShort==='function'?hardwareModelShort(row):'';if(!item.modelShort)delete item.modelShort;
  /* libCut — числа модели на момент постановки: жёлтое и ↺ — от них, а не от сегодняшней модели (после ✎ Edit поставленные
     метки не «изменены» и ↺ не подставляет новые числа, аудит 10.12.2026). */
  var c=shapeHwCutSnap(row.cutout);if(c){item.cut=c;item.libCut=JSON.parse(JSON.stringify(c));}else{delete item.cut;delete item.libCut;}
}
/* Угловой вырез стоит в углу: метка садится на ближний конец своей кромки. */
function shapeHwSnapCorner(item){
  if(!item||!item.cut||!shapeHwCutAtCorner(item.cut))return;
  var pt=shapeManufacturingEdgePoint(Object.assign({},item,{distance:0}),shapeManufacturingGeometry());
  var len=pt&&pt.edge&&pt.edge.len;if(!(len>0))return;
  item.distance=item.distance>len/2?Math.round(len*16)/16:0;
}
/* ---------- Template в карточке метки ---------- */
function shapeHwFocus(id,key){
  sHwFocus={id:String(id),key:String(key)};
  var item=shapeManufacturingItemById(id),box=document.getElementById('shapeHwPic_'+id);
  if(item&&item.cut&&box)box.innerHTML=shapeHwCutPictureSvg(item.cut,{w:400,h:330,hl:key});
}
function shapeHwCutSet(id,key,v){
  var item=shapeManufacturingItemById(id);if(!item||!item.cut)return;
  var p=fabParseDimStrict(String(v==null?'':v));
  if(!(p.ok&&p.v>=0))return shapeHwRenderKeep();
  var next=Object.assign({},item.cut);next[key]=p.v;
  var n=shapeHwCutNormalize(next);if(!n)return shapeHwRenderKeep();
  item.cut=n;sHwFocus={id:String(id),key:String(key)};shapeHwRenderKeep();
}
/* Перерисовка после ввода числа — когда фокус уже ушёл туда, куда кликнули или нажали Tab, и с возвратом фокуса в это же поле:
   раньше render() в change заменял поле под мышью, и следующее число никуда не вводилось (аудит 10.12.2026). */
function shapeHwRenderKeep(){
  setTimeout(function(){
    var a=document.activeElement,k=a&&a.getAttribute&&a.getAttribute('data-hw-field'),box=k&&a.closest&&a.closest('[data-hw-template]'),tid=box&&box.getAttribute('data-hw-template'),s0=a&&a.selectionStart,s1=a&&a.selectionEnd;
    render();
    if(!k)return;var n=document.querySelector((tid?'[data-hw-template="'+tid+'"] ':'')+'input[data-hw-field="'+k+'"]');
    if(n){n.focus();try{n.setSelectionRange(s0,s1);}catch(e){}}
  },0);
}
/* Размер своего выреза из 2D (карточка): контур — заново по чертежу; не встал — сказать и оставить как было. */
function shapeHwOwnSet(id,key,v){
  var item=shapeManufacturingItemById(id);if(!item||!item.cut||item.cut.type!=='own')return;
  var p=fabParseDimStrict(String(v==null?'':v).replace(/°\s*$/,''));if(!(p.ok&&p.v>0)){alert('Enter a size greater than zero.');return shapeHwRenderKeep();}
  var n=shapeHwOwnSetDim(item.cut,key,p.v);if(!n||n.error){alert(n&&n.error||'The drawing cannot take this size.');return shapeHwRenderKeep();}
  item.cut=n;sHwFocus={id:String(id),key:String(key)};shapeHwRenderKeep();
}
/* На чертеже у метки — имя модели или размеры выреза (владелец 11.12.2026: «кнопку в шаблоне — показать размеры, а не название
   шаблона, как опцию; базово — как есть»). */
function shapeHwShowSet(id,v){var item=shapeManufacturingItemById(id);if(!item)return;if(v==='sizes')item.onDrawing='sizes';else delete item.onDrawing;render();}
/* Метка своей модели, поставленная до 11.12.2026, хранила только контур: чертёж берём у модели, если контур тот же. */
function shapeHwOwnAdoptSketch(item){
  var c=item&&item.cut;if(!c||c.type!=='own'||c.sketch)return;
  var row=hardwareModelById(item.modelId),rc=row&&row.cutout;if(!rc||rc.type!=='own'||!rc.sketch)return;
  if(JSON.stringify(rc.pts)!==JSON.stringify(c.pts))return;
  c.sketch=JSON.parse(JSON.stringify(rc.sketch));if(item.libCut&&item.libCut.type==='own'&&!item.libCut.sketch)item.libCut.sketch=JSON.parse(JSON.stringify(rc.sketch));
}
function shapeHwCutCorners(id,v){
  var item=shapeManufacturingItemById(id);if(!item||!item.cut)return;
  var next=Object.assign({},item.cut,{corners:v});
  if(v==='radius'&&!next.r)next.r=.25;
  if((v==='holes'||v==='hole')&&!next.hole){next.hole=.625;next.toCentre=Math.max(.25,(next.depth||next.up||1)-.25);next.centres=Math.max(.25,(next.length||1)-.25);next.over=.125;}
  var n=shapeHwCutNormalize(next);if(n){item.cut=n;render();}
}
function shapeHwCutReset(id){
  var item=shapeManufacturingItemById(id),row=item&&hardwareModelById(item.modelId);
  var c=item&&(item.libCut?shapeHwCutSnap(item.libCut):row&&shapeHwCutSnap(row.cutout));if(c){item.cut=c;render();}
}
function shapeHwCornersHTML(cut,act){
  if(cut.type!=='notch'&&cut.type!=='corner')return '';
  var opts=cut.type==='notch'?[['square','Square'],['radius','Radius'],['holes','Holes']]:[['square','Square'],['radius','Radius'],['hole','Hole']];
  return `<span class='shape-hw-seg'>${opts.map(function(o){return `<button type='button' class='sm${cut.corners===o[0]?' on':''}' ${act(o[0])}>${o[1]}</button>`;}).join('')}</span>`;
}
function shapeHwTemplateHTML(item){
  if(!item||item.type==='hole'||!item.cut)return '';
  shapeHwOwnAdoptSketch(item);
  var id=String(item.id),cut=item.cut,row=hardwareModelById(item.modelId),base=item.libCut||(row&&row.cutout),lib=base&&base.type===cut.type?base:null,changed=false;
  var hl=sHwFocus&&sHwFocus.id===id?sHwFocus.key:null;
  /* Свой вырез из 2D: поля — размеры с его чертежа; отверстие — только если оно есть (владелец 11.12.2026). */
  var ownDims=cut.type==='own'?shapeHwOwnDims(cut):[],ownLib={};
  if(cut.type==='own'&&lib)shapeHwOwnDims(lib).forEach(function(d){ownLib[d.key]=d.v;});
  var ownHTML=ownDims.map(function(d){
    var was=ownLib[d.key],diff=was!=null&&Math.abs(was-d.v)>1e-6,txt=function(v){return d.deg?String(Math.round(v*100)/100)+'°':frac64(v);};if(diff)changed=true;
    return `<label class='${diff?'chg':''}${hl===d.key?' on':''}'${diff?` title='${esc('Model '+txt(was))}'`:''}>${esc(d.label)}<input data-hw-field='${esc(d.key)}' value='${esc(txt(d.v))}' ${onAct('change',shapeHwOwnSet,id,d.key,EL_VALUE)}></label>`;
  }).join('');
  if(cut.type==='own'&&lib&&!changed&&JSON.stringify(lib.pts)!==JSON.stringify(cut.pts))changed=true;
  var fields=ownHTML+shapeHwCutFields(cut).filter(function(f){return cut.type!=='own'||+cut.hole>0;}).map(function(f){
    var diff=lib&&lib[f[0]]!=null&&Math.abs(lib[f[0]]-cut[f[0]])>1e-6;if(diff)changed=true;
    return `<label class='${diff?'chg':''}${hl===f[0]?' on':''}'${diff?` title='${esc('Library '+frac64(lib[f[0]]))}'`:''}>${f[1]}<input data-hw-field='${f[0]}' value='${esc(frac64(cut[f[0]]))}' ${onAct('change',shapeHwCutSet,id,f[0],EL_VALUE)} ${onAct('focus',shapeHwFocus,id,f[0])}></label>`;
  }).join('');
  if(lib&&lib.corners&&lib.corners!==cut.corners)changed=true;
  var sizes=item.onDrawing==='sizes';
  return `<div class='shape-hw-tpl' data-hw-template='${esc(id)}'>
    <div class='shape-hw-show'><span>On the drawing</span><span class='shape-hw-seg'><button type='button' class='sm${sizes?'':' on'}' ${onAct('click',shapeHwShowSet,id,'')}>Name</button><button type='button' class='sm${sizes?' on':''}' ${onAct('click',shapeHwShowSet,id,'sizes')}>Sizes</button></span></div>
    <div class='shape-hw-pic gf-light' id='shapeHwPic_${esc(id)}'>${shapeHwCutPictureSvg(cut,{w:400,h:330,hl:hl})}</div>
    ${shapeHwCornersHTML(cut,function(v){return onAct('click',shapeHwCutCorners,id,v);})}
    <div class='shape-hw-fields'>${fields}</div>
    <div class='shape-hw-acts'>${changed?`<button type='button' class='sm' title='Back to library' ${onAct('click',shapeHwCutReset,id)}>↺</button>`:''}<button type='button' class='sm' ${onAct('click',shapeHwModalOpen,'save',id)}>⧉ Save as new</button><span></span>${row&&row.link?`<button type='button' class='sm' title='${esc(row.link)}' ${onAct('click',shapeHwOpenLink,row.link)}>Open ↗</button>`:''}<button type='button' class='sm' ${onAct('click',shapeHwPrintTemplate,id)}>Print template</button></div></div>`;
}
/* ---------- Лист шаблона (печать по кнопке, когда шаблон нужен) ----------
   Шапка — что и где стоит: вид · модель, заказ, строка, кромка и расстояние до центра; QR маленький справа — на
   страницу производителя. Остальной лист — картинка выреза со всеми размерами (владелец 09.12.2026: «размер петли
   максимально большой, а QR не большой»). */
function shapeHwItemWhereText(item){
  var g=shapeManufacturingGeometry(),edge=item.edge||'left',ed=g&&shapeMiEdgeDefs(item,g)[edge];if(!ed)return '';
  var fromEnd=shapeMiRefIsEnd(item.id),shown=shapeMiShownDistance(item,ed.len,shapeMiRun(item,ed)),d=+item.distance||0;
  /* Угловой в самом углу — так и пишем: «Top · left corner» (аудит 10.12.2026: шапка писала 15″, а вырез стоял в углу). */
  if(item.cut&&shapeHwCutAtCorner(item.cut)&&Math.min(d,ed.len-d)<1/32){var atEnd=d>ed.len/2,v=edge==='left'||edge==='right',side=shapeHwCornerSide(item,g,shapeHwWindows());return shapeMiEdgeTitle(item)+' · '+(v?(atEnd?'top':'bottom'):(atEnd?'right':'left'))+' corner'+(side?' · side '+shapeDim16(side.len):'');}
  var mid=shapeMiRefIsMid(item.id);
  return shapeMiEdgeTitle(item)+' · '+(mid?'centered · ':'')+shapeDim16(shown)+' '+shapeMiOriginText(edge,fromEnd&&!mid,!!shapeMiCutout(item));
}
function shapeHwTemplateSheetHTML(id){
  var item=shapeManufacturingItemById(id);if(!item||item.type==='hole'||!item.cut)return '';
  var row=hardwareModelById(item.modelId),order=typeof salesSheetOrder==='function'?salesSheetOrder():null,line=typeof shapeBridgeLine==='function'?shapeBridgeLine():null;
  var no=line&&typeof salesSheetLineNumber==='function'?salesSheetLineNumber(line):'';
  var head=[order&&order.businessNumber||'',no?'Line '+no:'',shapeHwItemWhereText(item)].filter(Boolean).join(' · ');
  return `<div class='print-hw-sheet'><div class='print-hw-head'><div><b data-raw>${esc(hardwareKindName(item.type).toUpperCase()+' · '+(item.model||''))}</b><span data-raw>${esc(head)}</span></div></div>
    <div class='print-hw-pic'>${shapeHwCutPictureSvg(item.cut,{w:720,h:820})}</div>
    <div class='print-hw-foot'><span>Template · the cut file does not change</span><span>${shapeHwToday()}</span></div></div>`;
}
/* Дата листа — по часам этого ПК (Торонто), а не UTC: вечером UTC уже завтра (аудит 10.12.2026). */
function shapeHwToday(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function shapeHwPrintTemplate(id){var html=shapeHwTemplateSheetHTML(id);if(html)printSheet(html,'');}
/* Страница производителя — в новой вкладке, без доступа к ERP (noopener). */
function shapeHwOpenLink(url){if(/^https?:\/\//i.test(String(url||'')))window.open(String(url),'_blank','noopener,noreferrer');}
/* ---------- Окно: новая модель, копия, сохранить как новую, правка из Master Data ---------- */
/* mode: new — из библиотеки; edit — правка модели id; copy — копия модели id; save — из Template метки id; md — карточка
   Master Data. */
function shapeHwModalOpen(mode,id){
  var kind=sHwLib?sHwLib.type:'',d={name:'',series:'',maker:'',link:'',cut:null,kind:kind};
  if(mode==='copy'||mode==='edit'){var r=hardwareModelById(id);if(!r)return;d={name:r.name+(mode==='copy'?' copy':''),series:r.series,maker:r.maker,link:r.link,cut:r.cutout?JSON.parse(JSON.stringify(r.cutout)):null,kind:r.kind};}
  if(mode==='save'){var it=shapeManufacturingItemById(id),rr=it&&hardwareModelById(it.modelId);if(!it)return;d={name:(it.model||'')+' copy',series:rr?rr.series:'',maker:rr?rr.maker:'',link:rr?rr.link:'',cut:it.cut?JSON.parse(JSON.stringify(it.cut)):null,kind:it.type};}
  if(mode==='md'){if(typeof mdHwModelDraft==='undefined'||!mdHwModelDraft)return;var m=mdHwModelDraft;d={name:m.name,series:m.series,maker:m.maker,link:m.link,cut:m.cutout?JSON.parse(JSON.stringify(m.cutout)):null,kind:m.kind};}
  if(!d.kind)return;
  sHwModal={mode:mode,id:String(id||''),d:d,focus:null};render();
}
function shapeHwModalClose(){sHwModal=null;render();}
/* Имя занято другой моделью того же вида — сохранить нельзя (владелец: «по старому нельзя сохранить»). */
function shapeHwModalNameTaken(){
  var d=sHwModal.d,own=sHwModal.mode==='edit'?sHwModal.id:sHwModal.mode==='md'&&typeof mdHwModelDraft!=='undefined'&&mdHwModelDraft?mdHwModelDraft.id:null,row=hardwareModelByName(d.name,d.kind);
  return !!row&&row.id!==own;
}
function shapeHwModalOk(){var d=sHwModal&&sHwModal.d;return !!d&&!!String(d.name||'').trim()&&!shapeHwModalNameTaken()&&(!d.cut||!!shapeHwCutNormalize(d.cut));}
function shapeHwModalLive(){
  var d=sHwModal.d,pic=document.getElementById('shapeHwModalPic'),add=document.getElementById('shapeHwModalAdd'),nm=document.getElementById('shapeHwModalName');
  var c=d.cut&&shapeHwCutNormalize(d.cut);
  if(pic)pic.innerHTML=shapeHwCutPictureSvg(c,{w:400,h:360,hl:sHwModal.focus});
  if(add)add.disabled=!shapeHwModalOk();
  if(nm)nm.classList.toggle('bad',!String(d.name||'').trim()||shapeHwModalNameTaken());
}
function shapeHwModalSet(key,v){if(!sHwModal)return;sHwModal.d[key]=String(v==null?'':v);shapeHwModalLive();}
function shapeHwModalNum(key,v){
  if(!sHwModal||!sHwModal.d.cut)return;var p=fabParseDimStrict(String(v==null?'':v));
  sHwModal.d.cut[key]=p.ok?p.v:0;sHwModal.focus=key;shapeHwModalLive();
}
function shapeHwModalFocus(key){if(!sHwModal)return;sHwModal.focus=String(key);shapeHwModalLive();}
function shapeHwModalType(v){
  if(!sHwModal)return;var d=sHwModal.d;
  var base={notch:{type:'notch',corners:'holes',depth:1.75,length:2.5,hole:.625,toCentre:1.5,centres:2.25},corner:{type:'corner',corners:'hole',along:2,up:2,hole:.5,over:.125},
    slot:{type:'slot',opening:1,hole:.75,toCentre:.875},holes:{type:'holes',count:2,hole:.625,toCentre:1.4375,centres:2.25},patch:{type:'patch',depth:1.4375,flat:2.6875,r1:3.15625,r2:2.15625,hole:.75,holeAlong:5.8125,holeIn:1.40625},own:{type:'own',pts:[],hole:0,holeAlong:0,holeIn:0}};
  d.cut=base[v]?JSON.parse(JSON.stringify(base[v])):null;sHwModal.focus=null;render();
}
function shapeHwModalCorners(v){if(!sHwModal||!sHwModal.d.cut)return;var c=sHwModal.d.cut;c.corners=v;if(v==='radius'&&!c.r)c.r=.25;if((v==='holes'||v==='hole')&&!c.hole){c.hole=.625;c.toCentre=Math.max(.25,(c.depth||c.up||1)-.25);c.centres=Math.max(.25,(c.length||1)-.25);c.over=.125;}render();}
function shapeHwModalCount(v){if(!sHwModal||!sHwModal.d.cut)return;sHwModal.d.cut.count=+v===2?2:1;if(sHwModal.d.cut.count===2&&!sHwModal.d.cut.centres)sHwModal.d.cut.centres=2.25;render();}
function shapeHwModalSave(){
  if(!sHwModal||!shapeHwModalOk())return;
  var m=sHwModal,d=m.d,cut=d.cut?shapeHwCutNormalize(d.cut,true):null;
  if(m.mode==='md'){mdHwModelDraft.name=d.name.trim();mdHwModelDraft.series=d.series;mdHwModelDraft.maker=d.maker.trim();mdHwModelDraft.link=d.link.trim();mdHwModelDraft.cutout=cut;sHwModal=null;render();return;}
  /* Edit — та же модель справочника: новые метки берут её числа, поставленные на стекло держат свою копию. */
  if(m.mode==='edit'){var ed=hardwareModelById(m.id);if(!ed)return;ed.name=d.name.trim();ed.maker=d.maker.trim();ed.link=d.link.trim();ed.cutout=cut;normalizeHardwareCatalog();sHwModal=null;touch();render();return;}
  var row=normalizeHardwareModel({kind:d.kind,name:d.name.trim(),series:d.series,maker:d.maker.trim(),link:d.link.trim(),cutout:cut,active:true});
  if(!row)return;DB.hardwareModel.push(row);normalizeHardwareCatalog();
  if(m.mode==='save'){var it=shapeManufacturingItemById(m.id);if(it){it.modelId=row.id;it.model=row.name;var sc=shapeHwCutSnap(cut);if(sc)it.cut=sc;}}
  sHwModal=null;touch();render();
}
/* Свой вырез рисуют в том же 2D sketch, что и фигуру. Окно модели на это время прячется (оно выше чертежа) и
   возвращается с контуром после Save. */
function shapeHwModalSketch(){
  if(!sHwModal||!sHwModal.d.cut||sHwModal.d.cut.type!=='own'||shapeSketchWin||!shapeSketchHere())return;
  var c=sHwModal.d.cut,sketch=(c.sketch&&shapeNormalizeSketch(c.sketch))||ShapeSketch.empty();
  if(!c.sketch&&shapeSketchUnitsLast==='mm')sketch.u='mm';
  var root=document.createElement('div');root.className='sk';root.setAttribute('role','dialog');root.setAttribute('aria-label','2D sketch');
  if(document.activeElement)document.activeElement.blur();
  document.body.appendChild(root);document.body.classList.add('sk-open');
  var done=function(){shapeSketchClose();if(sHwModal)sHwModal.sketching=false;render();};
  shapeSketchWin={root:root,app:shapeSketchMount(root,{sketch:sketch,title:'Cutout · 2D Sketch',
    onCancel:function(changed){if(changed&&!confirm('Discard the changes?'))return;done();},
    onSave:function(sk){
      var made=shapeSketchPreview(sk);if(!made.ok){alert(made.error);return;}
      var n=shapeHwCutOwnFromSketch(made.preview.points,sk,sHwModal&&sHwModal.d.cut);if(!n){alert('The outline is not usable.');return;}
      if(sHwModal)sHwModal.d.cut=n;done();}})};
  shapeSketchPhoneWatch(true);sHwModal.sketching=true;render();
}
function shapeHwModalHTML(){
  if(!sHwModal||sHwModal.sketching)return shapeHwDxfHTML();
  var m=sHwModal,d=m.d,c=d.cut,ok=shapeHwModalOk(),taken=shapeHwModalNameTaken();
  var title=(m.mode==='md'?'Cutout · ':m.mode==='new'?'New ':m.mode==='edit'?'Edit · ':'Copy · ')+(m.mode==='new'?esc(hardwareKindName(d.kind)).toLowerCase():esc(m.mode==='edit'?(hardwareModelById(m.id)||{}).name||d.name:d.name.replace(/ copy$/,'')));
  var num=function(f){return `<label class='${m.focus===f[0]?'on':''}'>${f[1]}<input data-hw-field='${f[0]}' value='${esc(c&&c[f[0]]?frac64(c[f[0]]):'')}' ${onAct('input',shapeHwModalNum,f[0],EL_VALUE)} ${onAct('focus',shapeHwModalFocus,f[0])}></label>`;};
  var types=[['','Name only']].concat(SHAPE_HW_CUT_TYPES.map(function(t){return [t,SHAPE_HW_CUT_NAMES[t]];}));
  return `<div class='sales-service-modal-back sales-dialog-back' ${onActSelf('click',shapeHwModalClose)}><div class='sales-service-modal sales-dialog shape-hw-modal' role='dialog' aria-modal='true' aria-label='${title}'>
    <div class='sales-service-modal-head'><div><h3 data-raw>${title}</h3></div><button type='button' aria-label='Close' ${onAct('click',shapeHwModalClose)}>×</button></div>
    <div class='sales-dialog-body shape-hw-modal-body'><div class='shape-hw-modal-form'>
      <div class='shape-hw-two'><label>Name<input id='shapeHwModalName' class='${!String(d.name).trim()||taken?'bad':''}' value='${esc(d.name)}' ${onAct('input',shapeHwModalSet,'name',EL_VALUE)}></label>
        <label>Maker<input list='shapeHwMakers' value='${esc(d.maker||'')}' ${onAct('input',shapeHwModalSet,'maker',EL_VALUE)}><datalist id='shapeHwMakers'>${hardwareMakers().map(function(k){return `<option value='${esc(k)}'>`;}).join('')}</datalist></label></div>
      <label>Link<input value='${esc(d.link||'')}' placeholder='https://' ${onAct('input',shapeHwModalSet,'link',EL_VALUE)}></label>
      <label>Cutout<select ${onAct('change',shapeHwModalType,EL_VALUE)}>${types.map(function(t){return `<option value='${t[0]}' ${(c?c.type:'')===t[0]?'selected':''}>${t[1]}</option>`;}).join('')}</select></label>
      ${c&&c.type==='own'&&shapeSketchHere()?`<button type='button' class='sm shape-hw-draw' ${onAct('click',shapeHwModalSketch)}>✎ Draw in 2D</button>`:''}
      ${c&&(c.type==='notch'||c.type==='corner')?shapeHwCornersHTML(c,function(v){return onAct('click',shapeHwModalCorners,v);}):c&&c.type==='holes'?`<label>Holes<select ${onAct('change',shapeHwModalCount,EL_VALUE)}><option value='1' ${c.count!==2?'selected':''}>1</option><option value='2' ${c.count===2?'selected':''}>2</option></select></label>`:''}
      <div class='shape-hw-two'>${c?shapeHwCutFields(shapeHwCutNormalize(c)||c).map(num).join(''):''}</div></div>
      <div class='shape-hw-pic gf-light' id='shapeHwModalPic'>${shapeHwCutPictureSvg(c&&shapeHwCutNormalize(c),{w:400,h:360,hl:m.focus})}</div></div>
    <div class='shape-hw-modal-foot'><button type='button' class='sm' ${onAct('click',shapeHwModalClose)}>Cancel</button><button type='button' class='pri sm' id='shapeHwModalAdd' ${ok?'':'disabled'} ${onAct('click',shapeHwModalSave)}>${m.mode==='md'?'Apply':m.mode==='edit'?'Save':'Add'}</button></div></div></div>`;
}
/* ---------- Finished DXF: без вырезов или с ними (владелец 09.12.2026) ----------
   Окно — только если на стекле есть вырез фурнитуры; без вырезов файл такой же, как раньше. Метки на стороне внутреннего
   выреза (#504) входят: окно + его пазы — одна петля на CUTOUTS (владелец 10.12.2026). */
/* Окно «No / With cutouts» — и когда на стекле одни отверстия Fabrication (владелец 11.12.2026: «отверстие 3 × 3 я не получил»). */
function shapeHwDxfCuts(){return !!sDraft&&shapeManufacturingItems().some(function(it){return it.type==='hole'||it.type!=='hole'&&it.cut;});}
function shapeHwDxfOpen(src,lite){sHwDxf={src:src==='prod'?'prod':'draft',cuts:false,lite:lite==null?'':lite};render();}
function shapeHwDxfClose(){sHwDxf=null;render();}
function shapeHwDxfPick(v){if(sHwDxf){sHwDxf.cuts=v==='with';render();}}
function shapeHwDxfGo(){
  var d=sHwDxf;sHwDxf=null;render();if(!d)return;
  if(d.src==='prod')shapeProdDownloadDxf('finished',d.cuts?'with':'none',d.lite);else downloadShapeArtifact('finished',d.cuts?'with':'none',d.lite);
}
function shapeHwDxfHTML(){
  if(!sHwDxf)return '';
  var opt=function(v,b,t){var on=sHwDxf.cuts===(v==='with');return `<label class='shape-hw-dxf-opt${on?' on':''}'><input type='radio' name='shapeHwDxf' ${on?'checked':''} ${onAct('change',shapeHwDxfPick,v)}><span><b>${b}</b><small>${t}</small></span></label>`;};
  return `<div class='sales-service-modal-back sales-dialog-back' ${onActSelf('click',shapeHwDxfClose)}><div class='sales-service-modal sales-dialog shape-hw-dxf' role='dialog' aria-modal='true' aria-label='Download DXF'>
    <div class='sales-service-modal-head'><div><h3>Download DXF</h3></div><button type='button' aria-label='Close' ${onAct('click',shapeHwDxfClose)}>×</button></div>
    <div class='sales-dialog-body shape-hw-dxf-body'>${opt('none','No cutouts','as the Cutting Shape')}${opt('with','With cutouts','hinge, clamp, patch cutouts and holes')}</div>
    <div class='shape-hw-modal-foot'><button type='button' class='sm' ${onAct('click',shapeHwDxfClose)}>Cancel</button><button type='button' class='pri sm' id='shapeHwDxfGo' ${onAct('click',shapeHwDxfGo)}>Download</button></div></div></div>`;
}
/* Стекло без вырезов фурнитуры для DXF «With cutouts»: P — контур в координатах формы, cutouts — окна формы точками (как в
   Finished DXF). Окна вычитаются вместе с пазами меток (и меток на стороне окна): окно + его вырезы — одна петля на CUTOUTS.
   Отверстие целиком в оставшемся стекле — CIRCLE; задевает кромку, окно или паз — частью контура. Не собралось — error, файла нет
   (владелец 10.12.2026: «лучше не давать скачивать, чем выдавать пустотой файл»). circles — окружности дуг и кругов вырезов:
   DXF пишет их дуги этими числами точно (shape/dxf-arcs). */
function shapeHwGlassCuts(P,cutouts){
  var g=shapeManufacturingGeometry();if(!g||!P||!P.length)return null;
  var wins=shapeHwWindows(),polys=[],holes=[],arcs=[];
  shapeManufacturingItems().forEach(function(it){
    /* Отверстия Fabrication (Hole Single / Double / Triple, и из файла DXF) — кругом внутри стекла, поперёк кромки, окна или
       выреза — частью контура; за стеклом и в окне — нечего сверлить (предупреждение даёт проверка формы). */
    if(it.type==='hole'){var hd=fabParseDimStrict(it.diameter),hr=hd.ok&&hd.v>0?hd.v/2:0;if(!hr)return;
      shapeHoleCenters(it).forEach(function(c){var pts=shapeHwArcPts(c,hr,0,2*Math.PI);pts.pop();arcs.push({cx:c[0],cy:c[1],r:hr});holes.push({k:'circle',c:c,r:hr,hole:true,pts:pts});});return;}
    if(!it.cut)return;var o=shapeHwItemFrame(it,g,wins);if(!o)return;
    shapeHwCutShapesAt(it.cut,o).forEach(function(s){
      if(s.k==='circle')arcs.push({cx:s.c[0],cy:s.c[1],r:s.r});else arcs.push.apply(arcs,s.arcs||[]);
      if(s.hole)holes.push(s);else polys.push(s.pts);});
  });
  var winPolys=(cutouts&&cutouts.length?cutouts:wins).filter(function(W){return W&&W.length>2;});
  var cutsAll=polys.concat(winPolys),inGlass=function(x){return shapeHwIn(x,P)&&!cutsAll.some(function(C){return shapeHwIn(x,C);});},circles=[];
  /* Одно и то же отверстие дважды — один круг; отверстия внахлёст и окно внутри отверстия — одним контуром: полные круги
     поверх друг друга станок пройдёт по уже вырезанному (аудит 13.12.2026). */
  var far=function(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1]);};
  holes=holes.filter(function(h,i){return !holes.slice(0,i).some(function(q){return far(q.c,h.c)<1e-4&&Math.abs(q.r-h.r)<1e-4;});});
  holes.forEach(function(h){
    var alone=!holes.some(function(q){return q!==h&&far(q.c,h.c)<q.r+h.r-1e-6;})&&!cutsAll.some(function(C){return C.some(function(x){return far(x,h.c)<h.r-1e-6;});});
    if(alone&&inGlass(h.c)&&h.pts.every(inGlass))circles.push({c:h.c,r:h.r});else polys.push(h.pts);});
  var res=shapeHwGlassMinus(P,polys.concat(winPolys));
  if(!res.ok)return {error:'The cutouts could not be joined into one outline — check marks that overlap.'};
  var sa=function(L){var a=0;for(var i=0;i<L.length;i++){var p=L[i],q=L[(i+1)%L.length];a+=p[0]*q[1]-q[0]*p[1];}return a/2;};
  return {outer:res.loops.filter(function(L){return sa(L)>0;}),inner:res.loops.filter(function(L){return sa(L)<0;}),holes:circles,circles:arcs};
}
/* ---------- Вырез на чертеже ----------
   Контур — по точке метки на её кромке: вдоль кромки (от начала к концу) и внутрь стекла. Угловой — от ближнего угла. */
/* Окна формы (внутренние вырезы) — прямоугольники в координатах формы: по ним проба «стекло или нет». */
function shapeHwWindows(){
  return (typeof shapeCutoutFeatures==='function'?shapeCutoutFeatures():[]).map(function(f){
    var x=inch(f.x),y=inch(f.y),w=inch(f.width),h=inch(f.height);return isFinite(x+y+w+h)&&w>0&&h>0?[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]:null;}).filter(Boolean);
}
/* Оси выреза метки в координатах формы, одни для чертежа и DXF (аудит 10.12.2026). Вдоль кромки — по отрезку контура или окна
   под точкой метки (у дуги — касательная, а не хорда); внутрь — туда, где проба точкой попадает в стекло, а не в окно и не наружу
   (у вогнутой формы и у стороны окна среднее вершин ошибалось). Угловой — от ближнего конца своей кромки; не в самом углу
   (Distance) — off: за u = 0 стекло не трогаем. */
function shapeHwItemFrame(item,g,wins){
  var pt=shapeManufacturingEdgePoint(item,g);if(!pt||!pt.edge)return null;
  var p=[pt.x,pt.y],a=pt.edge.start,b=pt.edge.end,ex=b[0]-a[0],ey=b[1]-a[1],eL=Math.hypot(ex,ey)||1;ex/=eL;ey/=eL;
  var tx=ex,ty=ey,off=false,best=null;
  if(shapeHwCutAtCorner(item.cut)){var dA=Math.hypot(p[0]-a[0],p[1]-a[1]),dB=Math.hypot(p[0]-b[0],p[1]-b[1]);if(dB<dA){tx=-ex;ty=-ey;}off=Math.min(dA,dB)>1e-3;}
  else{
    [g.P].concat(wins).forEach(function(P){for(var i=0;i<P.length;i++){var s0=P[i],s1=P[(i+1)%P.length],dx=s1[0]-s0[0],dy=s1[1]-s0[1],L2=dx*dx+dy*dy;if(L2<1e-12)continue;
      var u=Math.max(0,Math.min(1,((p[0]-s0[0])*dx+(p[1]-s0[1])*dy)/L2)),qx=s0[0]+dx*u-p[0],qy=s0[1]+dy*u-p[1],d=qx*qx+qy*qy;if(!best||d<best.d)best={d:d,dx:dx,dy:dy,L:Math.sqrt(L2)};}});
    if(best&&best.d<1e-4){tx=best.dx/best.L;ty=best.dy/best.L;if(tx*ex+ty*ey<0){tx=-tx;ty=-ty;}}
  }
  var nx=-ty,ny=tx,glass=function(x){return shapeHwIn(x,g.P)&&!wins.some(function(W){return shapeHwIn(x,W);});},q=[p[0]+tx*.02,p[1]+ty*.02];
  if(!glass([q[0]+nx*.01,q[1]+ny*.01])&&glass([q[0]-nx*.01,q[1]-ny*.01])){nx=-nx;ny=-ny;}
  return {x:p[0],y:p[1],tx:tx,ty:ty,nx:nx,ny:ny,off:off};
}
/* Угловой вырез в непрямом углу: форма — под прямым углом к своей кромке (владелец 10.12.2026: «вариант А самый правильный»),
   но по боковой кромке выходит другая длина — её и пишем («нужно показывать реальную цифру»). Ответ: {len, C, s, t} в дюймах
   или null (прямой угол, не в углу, не угловой). */
function shapeHwCornerSide(item,g,wins){
  if(!item||!item.cut||!shapeHwCutAtCorner(item.cut)||!g||!g.P)return null;
  var o=shapeHwItemFrame(item,g,wins||[]);if(!o||o.off)return null;
  var P=g.P,C=[o.x,o.y],k=-1,best=1e-6;P.forEach(function(q,i){var d=Math.hypot(q[0]-C[0],q[1]-C[1]);if(d<best){best=d;k=i;}});if(k<0)return null;
  var nb=[P[(k-1+P.length)%P.length],P[(k+1)%P.length]].map(function(q){var dx=q[0]-C[0],dy=q[1]-C[1],L=Math.hypot(dx,dy)||1;return [dx/L,dy/L];});
  var s=nb.sort(function(a,b){return Math.abs(a[0]*o.tx+a[1]*o.ty)-Math.abs(b[0]*o.tx+b[1]*o.ty);})[0];
  if(Math.abs(s[0]*o.tx+s[1]*o.ty)<1e-3)return null;
  var len=0;shapeHwCutShapesAt(item.cut,o).forEach(function(sh){if(sh.hole)return;var Q=sh.pts;for(var i=0;i<Q.length;i++){var a=Q[i],b=Q[(i+1)%Q.length],ex=b[0]-a[0],ey=b[1]-a[1],den=s[0]*ey-s[1]*ex;if(Math.abs(den)<1e-12)continue;
    var wx=a[0]-C[0],wy=a[1]-C[1],lam=(wx*ey-wy*ex)/den,mu=(wx*s[1]-wy*s[0])/den;if(mu>=-1e-9&&mu<=1+1e-9&&lam>len)len=lam;}});
  return len>1e-6?{len:len,C:C,s:s,t:[o.tx,o.ty]}:null;
}
/* Вырез на чертеже: оси из shapeHwItemFrame (дюймы) переводятся в точки экрана; обрезка — по стеклу и окнам. */
function shapeHwItemCutSvg(item,T,pt,AT){
  if(!item||!item.cut||!pt||!pt.edge||!T||!T.P)return '';
  var gm=shapeIsDxfSource(sDraft)?null:shapeManufacturingGeometry(),wins=shapeHwWindows(),o=shapeHwItemFrame(item,{P:T.P,b:T.b,V:gm&&gm.V,ids:gm&&gm.ids},wins);if(!o)return '';
  var P0=AT([o.x,o.y]),Pt=AT([o.x+o.tx,o.y+o.ty]),Pn=AT([o.x+o.nx,o.y+o.ny]),sc=T.sc||1,f=function(n){return Math.round(n*10)/10;};
  var ring=function(P){return 'M'+P.map(function(q){var z=AT(q);return f(z[0])+' '+f(z[1]);}).join('L')+'Z';};
  return shapeHwCutSvgOnGlass(item.cut,{x:P0[0],y:P0[1],tx:(Pt[0]-P0[0])/sc,ty:(Pt[1]-P0[1])/sc,nx:(Pn[0]-P0[0])/sc,ny:(Pn[1]-P0[1])/sc,sc:sc,sw:1.1,off:o.off,clipD:ring(T.P)+wins.map(ring).join('')});
}
