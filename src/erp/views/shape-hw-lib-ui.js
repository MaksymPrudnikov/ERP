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
   OUT: shapeHwLibOpen, shapeHwLibHTML (панель под кнопками), shapeHwTemplateHTML (блок карточки), shapeHwModalHTML
        (окно модели и окно DXF), shapeHwModalOpen (и для Master Data), shapeHwApplyModel (снимок выреза в метку),
        shapeHwItemCutSvg (контур на чертеже), shapeHwTemplateSheetHTML (лист шаблона), shapeHwDxfCuts /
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
function shapeHwCutSnap(cut){return cut?shapeHwCutNormalize(cut):null;}
/* Снимок модели в метке: имя и вырез — как у справочника сейчас; дальше заказ живёт своей копией. */
function shapeHwApplyModel(item,row){
  if(!item||!row)return;
  item.modelId=row.id;item.model=row.name;
  var c=shapeHwCutSnap(row.cutout);if(c)item.cut=c;else delete item.cut;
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
  if(!(p.ok&&p.v>=0))return render();
  var next=Object.assign({},item.cut);next[key]=p.v;
  var n=shapeHwCutNormalize(next);if(!n)return render();
  item.cut=n;sHwFocus={id:String(id),key:String(key)};render();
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
  var c=row&&shapeHwCutSnap(row.cutout);if(c){item.cut=c;render();}
}
function shapeHwCornersHTML(cut,act){
  if(cut.type!=='notch'&&cut.type!=='corner')return '';
  var opts=cut.type==='notch'?[['square','Square'],['radius','Radius'],['holes','Holes']]:[['square','Square'],['radius','Radius'],['hole','Hole']];
  return `<span class='shape-hw-seg'>${opts.map(function(o){return `<button type='button' class='sm${cut.corners===o[0]?' on':''}' ${act(o[0])}>${o[1]}</button>`;}).join('')}</span>`;
}
function shapeHwTemplateHTML(item){
  if(!item||item.type==='hole'||!item.cut)return '';
  var id=String(item.id),cut=item.cut,row=hardwareModelById(item.modelId),lib=row&&row.cutout&&row.cutout.type===cut.type?row.cutout:null,changed=false;
  var hl=sHwFocus&&sHwFocus.id===id?sHwFocus.key:null;
  var fields=shapeHwCutFields(cut).map(function(f){
    var diff=lib&&lib[f[0]]!=null&&Math.abs(lib[f[0]]-cut[f[0]])>1e-6;if(diff)changed=true;
    return `<label class='${diff?'chg':''}${hl===f[0]?' on':''}'${diff?` title='${esc('Library '+frac64(lib[f[0]]))}'`:''}>${f[1]}<input data-hw-field='${f[0]}' value='${esc(frac64(cut[f[0]]))}' ${onAct('change',shapeHwCutSet,id,f[0],EL_VALUE)} ${onAct('focus',shapeHwFocus,id,f[0])}></label>`;
  }).join('');
  if(lib&&lib.corners&&lib.corners!==cut.corners)changed=true;
  return `<div class='shape-hw-tpl' data-hw-template='${esc(id)}'>
    <div class='shape-hw-pic' id='shapeHwPic_${esc(id)}'>${shapeHwCutPictureSvg(cut,{w:400,h:330,hl:hl})}</div>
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
  var fromEnd=shapeMiRefIsEnd(item.id),shown=shapeMiShownDistance(item,ed.len,shapeMiRun(item,ed));
  return shapeMiEdgeTitle(item)+' · '+shapeDim16(shown)+' '+shapeMiOriginText(edge,fromEnd,!!shapeMiCutout(item));
}
function shapeHwQrSvg(text){
  var m=typeof qrMatrix==='function'&&text?qrMatrix(String(text)):null;if(!m)return '';var n=m.length;
  return `<svg class='print-hw-qr' viewBox='-2 -2 ${n+4} ${n+4}' shape-rendering='crispEdges'><rect x='-2' y='-2' width='${n+4}' height='${n+4}' fill='#fff'/><path d='${qrRuns(m).map(function(r){return 'M'+r.x+' '+r.y+'h'+r.w+'v1h'+(-r.w)+'z';}).join('')}' fill='#000'/></svg>`;
}
function shapeHwTemplateSheetHTML(id){
  var item=shapeManufacturingItemById(id);if(!item||item.type==='hole'||!item.cut)return '';
  var row=hardwareModelById(item.modelId),order=typeof salesSheetOrder==='function'?salesSheetOrder():null,line=typeof shapeBridgeLine==='function'?shapeBridgeLine():null;
  var no=line&&typeof salesSheetLineNumber==='function'?salesSheetLineNumber(line):'';
  var head=[order&&order.businessNumber||'',no?'Line '+no:'',shapeHwItemWhereText(item)].filter(Boolean).join(' · '),qr=row&&/^https?:\/\//i.test(row.link||'')?shapeHwQrSvg(row.link):'';
  return `<div class='print-hw-sheet'><div class='print-hw-head'><div><b data-raw>${esc(hardwareKindName(item.type).toUpperCase()+' · '+(item.model||''))}</b><span data-raw>${esc(head)}</span></div>${qr?`<div class='print-hw-qrbox'><span data-raw>${esc(row.maker||'')}<br>${esc(row.name)}</span>${qr}</div>`:''}</div>
    <div class='print-hw-pic'>${shapeHwCutPictureSvg(item.cut,{w:720,h:820})}</div>
    <div class='print-hw-foot'><span>Template · the cut file does not change</span><span>${new Date().toISOString().slice(0,10)}</span></div></div>`;
}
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
      <div class='shape-hw-pic' id='shapeHwModalPic'>${shapeHwCutPictureSvg(c&&shapeHwCutNormalize(c),{w:400,h:360,hl:m.focus})}</div></div>
    <div class='shape-hw-modal-foot'><button type='button' class='sm' ${onAct('click',shapeHwModalClose)}>Cancel</button><button type='button' class='pri sm' id='shapeHwModalAdd' ${ok?'':'disabled'} ${onAct('click',shapeHwModalSave)}>${m.mode==='md'?'Apply':m.mode==='edit'?'Save':'Add'}</button></div></div></div>`;
}
/* ---------- Finished DXF: без вырезов или с ними (владелец 09.12.2026) ----------
   Окно — только если на стекле есть вырез фурнитуры; без вырезов файл такой же, как раньше. Метка на стороне
   внутреннего выреза в контур не входит. */
function shapeHwDxfCuts(){return !!sDraft&&shapeManufacturingItems().some(function(it){return it.type!=='hole'&&it.cut&&!it.cutoutId;});}
function shapeHwDxfOpen(src){sHwDxf={src:src==='prod'?'prod':'draft',cuts:false};render();}
function shapeHwDxfClose(){sHwDxf=null;render();}
function shapeHwDxfPick(v){if(sHwDxf){sHwDxf.cuts=v==='with';render();}}
function shapeHwDxfGo(){
  var d=sHwDxf;sHwDxf=null;render();if(!d)return;
  if(d.src==='prod')shapeProdDownloadDxf('finished',d.cuts?'with':'none');else downloadShapeArtifact('finished',d.cuts?'with':'none');
}
function shapeHwDxfHTML(){
  if(!sHwDxf)return '';
  var opt=function(v,b,t){var on=sHwDxf.cuts===(v==='with');return `<label class='shape-hw-dxf-opt${on?' on':''}'><input type='radio' name='shapeHwDxf' ${on?'checked':''} ${onAct('change',shapeHwDxfPick,v)}><span><b>${b}</b><small>${t}</small></span></label>`;};
  return `<div class='sales-service-modal-back sales-dialog-back' ${onActSelf('click',shapeHwDxfClose)}><div class='sales-service-modal sales-dialog shape-hw-dxf' role='dialog' aria-modal='true' aria-label='Download DXF'>
    <div class='sales-service-modal-head'><div><h3>Download DXF</h3></div><button type='button' aria-label='Close' ${onAct('click',shapeHwDxfClose)}>×</button></div>
    <div class='sales-dialog-body shape-hw-dxf-body'>${opt('none','No cutouts','as the Cutting Shape')}${opt('with','With cutouts','hinge, clamp and patch cutouts')}</div>
    <div class='shape-hw-modal-foot'><button type='button' class='sm' ${onAct('click',shapeHwDxfClose)}>Cancel</button><button type='button' class='pri sm' id='shapeHwDxfGo' ${onAct('click',shapeHwDxfGo)}>Download</button></div></div></div>`;
}
/* Стекло без вырезов фурнитуры для DXF: P — контур в координатах формы. {outer: петли, holes: отверстия внутри}. */
function shapeHwGlassCuts(P){
  var g=shapeManufacturingGeometry();if(!g||!P||!P.length)return null;
  var cx=0,cy=0;g.P.forEach(function(q){cx+=q[0];cy+=q[1];});cx/=g.P.length;cy/=g.P.length;
  var polys=[],holes=[];
  shapeManufacturingItems().forEach(function(it){
    if(it.type==='hole'||!it.cut||it.cutoutId)return;var pt=shapeManufacturingEdgePoint(it,g);if(!pt||!pt.edge)return;
    var o=shapeHwFrame(pt.edge.start,pt.edge.end,[pt.x,pt.y],[cx,cy],shapeHwCutAtCorner(it.cut));
    shapeHwCutShapesAt(it.cut,o).forEach(function(s){if(s.hole)holes.push({c:s.c,r:s.r});else polys.push(s.pts);});
  });
  return {outer:polys.length?shapeHwGlassMinus(P,polys):[P],holes:holes};
}
/* ---------- Вырез на чертеже ----------
   Контур — по точке метки на её кромке: вдоль кромки (от начала к концу) и внутрь стекла. Угловой — от ближнего угла. */
/* Оси выреза на кромке a→b в точке p: вдоль кромки и внутрь стекла (к центру cen); угловой — от ближнего конца.
   Одна и та же для чертежа (px) и для DXF (дюймы). */
function shapeHwFrame(a,b,p,cen,corner){
  var dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy)||1,tx=dx/L,ty=dy/L,nx=-ty,ny=tx;
  if((cen[0]-p[0])*nx+(cen[1]-p[1])*ny<0){nx=-nx;ny=-ny;}
  var o={x:p[0],y:p[1],tx:tx,ty:ty,nx:nx,ny:ny};
  if(corner){var atEnd=Math.hypot(p[0]-b[0],p[1]-b[1])<Math.hypot(p[0]-a[0],p[1]-a[1]),c0=atEnd?b:a;o.x=c0[0];o.y=c0[1];if(atEnd){o.tx=-tx;o.ty=-ty;}}
  return o;
}
function shapeHwItemCutSvg(item,T,pt,AT){
  if(!item||!item.cut||!pt||!pt.edge)return '';
  var poly=T.px||T.P.map(function(q){return shapeAt(T,q);}),cx=0,cy=0;poly.forEach(function(q){cx+=q[0];cy+=q[1];});cx/=poly.length;cy/=poly.length;
  var o=shapeHwFrame(AT(pt.edge.start),AT(pt.edge.end),AT([pt.x,pt.y]),[cx,cy],shapeHwCutAtCorner(item.cut));o.sc=T.sc||1;o.sw=1.1;
  return shapeHwCutSvgOnGlass(item.cut,o);
}
