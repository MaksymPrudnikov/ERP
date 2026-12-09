/* =====================================================================
   erp/views/shape-hw-lib-ui · библиотека вырезов фурнитуры в Fabrication
   «+ Hinge / + Clamp / + Patch» открывает библиотеку моделей вида: поиск, производитель, картинка выреза у каждой; клик
   по модели — и по кромке стекла. В карточке метки — Template: картинка и числа выреза; правка — только этот заказ
   (жёлтое, наведи — число библиотеки), ↺ — вернуть, ⧉ — сохранить как новую модель. Окно New / Copy: имя (старое
   нельзя), производитель, ссылка, вид выреза и его числа; поле, где курсор, подсвечено на картинке. Рез (Cutting Shape)
   вырез не меняет: это рисунок и шаблон для цеха.
   IN : справочник фурнитуры (erp/masterdata/hardware), метки фигуры (sDraft.manufacturingItems), shape/hw-cutout
   OUT: shapeHwLibOpen, shapeHwLibHTML (панель под кнопками), shapeHwTemplateHTML (блок карточки), shapeHwModalHTML,
        shapeHwModalOpen (и для Master Data), shapeHwApplyModel (снимок выреза в метку), shapeHwItemCutSvg (контур на чертеже)
   Решения владельца 09.12.2026: минимум текста, подсказок нет — подсветка на картинке; кнопки шапки одной высоты; в
   плитке упрощённо; числа — как на листе CRL; копия модели с новым именем, старое имя нельзя; Maker — свой список.
   ===================================================================== */
var sHwLib=null,sHwModal=null,sHwFocus=null;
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
      <button type='button' ${onAct('click',shapeHwModalOpen,'new','')}>✎ New</button><button type='button' class='shape-hw-copy' ${sHwLib.sel?'':'disabled'} ${onAct('click',shapeHwLibCopy)}>⧉ Copy</button><button type='button' title='Close' ${onAct('click',shapeHwLibClose)}>×</button></div>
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
/* Снимок модели в метке: имя и вырез — как у справочника сейчас; дальше заказ живёт своей копией. */
function shapeHwApplyModel(item,row){
  if(!item||!row)return;
  item.modelId=row.id;item.model=row.name;
  if(row.cutout)item.cut=JSON.parse(JSON.stringify(row.cutout));else delete item.cut;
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
  if(row&&row.cutout){item.cut=JSON.parse(JSON.stringify(row.cutout));render();}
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
    <div class='shape-hw-acts'>${changed?`<button type='button' class='sm' title='Back to library' ${onAct('click',shapeHwCutReset,id)}>↺</button>`:''}<button type='button' class='sm' ${onAct('click',shapeHwModalOpen,'save',id)}>⧉ Save as new</button><span></span>${row&&row.link?`<button type='button' class='sm' title='${esc(row.link)}' ${onAct('click',shapeHwOpenLink,row.link)}>Open ↗</button>`:''}</div></div>`;
}
/* Страница производителя — в новой вкладке, без доступа к ERP (noopener). */
function shapeHwOpenLink(url){if(/^https?:\/\//i.test(String(url||'')))window.open(String(url),'_blank','noopener,noreferrer');}
/* ---------- Окно: новая модель, копия, сохранить как новую, правка из Master Data ---------- */
/* mode: new — из библиотеки; copy — копия модели id; save — из Template метки id; md — карточка Master Data. */
function shapeHwModalOpen(mode,id){
  var kind=sHwLib?sHwLib.type:'',d={name:'',series:'',maker:'',link:'',cut:null,kind:kind};
  if(mode==='copy'){var r=hardwareModelById(id);if(!r)return;d={name:r.name+' copy',series:r.series,maker:r.maker,link:r.link,cut:r.cutout?JSON.parse(JSON.stringify(r.cutout)):null,kind:r.kind};}
  if(mode==='save'){var it=shapeManufacturingItemById(id),rr=it&&hardwareModelById(it.modelId);if(!it)return;d={name:(it.model||'')+' copy',series:rr?rr.series:'',maker:rr?rr.maker:'',link:rr?rr.link:'',cut:it.cut?JSON.parse(JSON.stringify(it.cut)):null,kind:it.type};}
  if(mode==='md'){if(typeof mdHwModelDraft==='undefined'||!mdHwModelDraft)return;var m=mdHwModelDraft;d={name:m.name,series:m.series,maker:m.maker,link:m.link,cut:m.cutout?JSON.parse(JSON.stringify(m.cutout)):null,kind:m.kind};}
  if(!d.kind)return;
  sHwModal={mode:mode,id:String(id||''),d:d,focus:null};render();
}
function shapeHwModalClose(){sHwModal=null;render();}
/* Имя занято другой моделью того же вида — сохранить нельзя (владелец: «по старому нельзя сохранить»). */
function shapeHwModalNameTaken(){
  var d=sHwModal.d,own=sHwModal.mode==='md'&&typeof mdHwModelDraft!=='undefined'&&mdHwModelDraft?mdHwModelDraft.id:null,row=hardwareModelByName(d.name,d.kind);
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
    slot:{type:'slot',opening:1,hole:.75,toCentre:.875},holes:{type:'holes',count:2,hole:.625,toCentre:1.4375,centres:2.25},patch:{type:'patch',depth:1.4375,flat:2.6875,r1:3.15625,r2:2.15625,hole:.75,holeAlong:5.8125,holeIn:1.40625}};
  d.cut=base[v]?JSON.parse(JSON.stringify(base[v])):null;sHwModal.focus=null;render();
}
function shapeHwModalCorners(v){if(!sHwModal||!sHwModal.d.cut)return;var c=sHwModal.d.cut;c.corners=v;if(v==='radius'&&!c.r)c.r=.25;if((v==='holes'||v==='hole')&&!c.hole){c.hole=.625;c.toCentre=Math.max(.25,(c.depth||c.up||1)-.25);c.centres=Math.max(.25,(c.length||1)-.25);c.over=.125;}render();}
function shapeHwModalCount(v){if(!sHwModal||!sHwModal.d.cut)return;sHwModal.d.cut.count=+v===2?2:1;if(sHwModal.d.cut.count===2&&!sHwModal.d.cut.centres)sHwModal.d.cut.centres=2.25;render();}
function shapeHwModalSave(){
  if(!sHwModal||!shapeHwModalOk())return;
  var m=sHwModal,d=m.d,cut=d.cut?shapeHwCutNormalize(d.cut):null;
  if(m.mode==='md'){mdHwModelDraft.name=d.name.trim();mdHwModelDraft.series=d.series;mdHwModelDraft.maker=d.maker.trim();mdHwModelDraft.link=d.link.trim();mdHwModelDraft.cutout=cut;sHwModal=null;render();return;}
  var row=normalizeHardwareModel({kind:d.kind,name:d.name.trim(),series:d.series,maker:d.maker.trim(),link:d.link.trim(),cutout:cut,active:true});
  if(!row)return;DB.hardwareModel.push(row);normalizeHardwareCatalog();
  if(m.mode==='save'){var it=shapeManufacturingItemById(m.id);if(it){it.modelId=row.id;it.model=row.name;if(cut)it.cut=JSON.parse(JSON.stringify(cut));}}
  sHwModal=null;touch();render();
}
function shapeHwModalHTML(){
  if(!sHwModal)return '';
  var m=sHwModal,d=m.d,c=d.cut,ok=shapeHwModalOk(),taken=shapeHwModalNameTaken();
  var title=(m.mode==='md'?'Cutout · ':m.mode==='new'?'New ':'Copy · ')+(m.mode==='new'?esc(hardwareKindName(d.kind)).toLowerCase():esc(d.name.replace(/ copy$/,'')));
  var num=function(f){return `<label class='${m.focus===f[0]?'on':''}'>${f[1]}<input data-hw-field='${f[0]}' value='${esc(c&&c[f[0]]?frac64(c[f[0]]):'')}' ${onAct('input',shapeHwModalNum,f[0],EL_VALUE)} ${onAct('focus',shapeHwModalFocus,f[0])}></label>`;};
  var types=[['','Name only']].concat(SHAPE_HW_CUT_TYPES.map(function(t){return [t,SHAPE_HW_CUT_NAMES[t]];}));
  return `<div class='sales-service-modal-back sales-dialog-back' ${onActSelf('click',shapeHwModalClose)}><div class='sales-service-modal sales-dialog shape-hw-modal' role='dialog' aria-modal='true' aria-label='${title}'>
    <div class='sales-service-modal-head'><div><h3 data-raw>${title}</h3></div><button type='button' aria-label='Close' ${onAct('click',shapeHwModalClose)}>×</button></div>
    <div class='sales-dialog-body shape-hw-modal-body'><div class='shape-hw-modal-form'>
      <div class='shape-hw-two'><label>Name<input id='shapeHwModalName' class='${!String(d.name).trim()||taken?'bad':''}' value='${esc(d.name)}' ${onAct('input',shapeHwModalSet,'name',EL_VALUE)}></label>
        <label>Maker<input list='shapeHwMakers' value='${esc(d.maker||'')}' ${onAct('input',shapeHwModalSet,'maker',EL_VALUE)}><datalist id='shapeHwMakers'>${hardwareMakers().map(function(k){return `<option value='${esc(k)}'>`;}).join('')}</datalist></label></div>
      <label>Link<input value='${esc(d.link||'')}' placeholder='https://' ${onAct('input',shapeHwModalSet,'link',EL_VALUE)}></label>
      <label>Cutout<select ${onAct('change',shapeHwModalType,EL_VALUE)}>${types.map(function(t){return `<option value='${t[0]}' ${(c?c.type:'')===t[0]?'selected':''}>${t[1]}</option>`;}).join('')}</select></label>
      ${c&&(c.type==='notch'||c.type==='corner')?shapeHwCornersHTML(c,function(v){return onAct('click',shapeHwModalCorners,v);}):c&&c.type==='holes'?`<label>Holes<select ${onAct('change',shapeHwModalCount,EL_VALUE)}><option value='1' ${c.count!==2?'selected':''}>1</option><option value='2' ${c.count===2?'selected':''}>2</option></select></label>`:''}
      <div class='shape-hw-two'>${c?shapeHwCutFields(shapeHwCutNormalize(c)||c).map(num).join(''):''}</div></div>
      <div class='shape-hw-pic' id='shapeHwModalPic'>${shapeHwCutPictureSvg(c&&shapeHwCutNormalize(c),{w:400,h:360,hl:m.focus})}</div></div>
    <div class='shape-hw-modal-foot'><button type='button' class='sm' ${onAct('click',shapeHwModalClose)}>Cancel</button><button type='button' class='pri sm' id='shapeHwModalAdd' ${ok?'':'disabled'} ${onAct('click',shapeHwModalSave)}>${m.mode==='md'?'Apply':'Add'}</button></div></div></div>`;
}
/* ---------- Вырез на чертеже ----------
   Контур — по точке метки на её кромке: вдоль кромки (от начала к концу) и внутрь стекла. Угловой — от ближнего угла. */
function shapeHwItemCutSvg(item,T,pt,AT){
  if(!item||!item.cut||!pt||!pt.edge)return '';
  var e=pt.edge,a=AT(e.start),b=AT(e.end),dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy)||1,tx=dx/L,ty=dy/L,p=AT([pt.x,pt.y]);
  var poly=T.px||T.P.map(function(q){return shapeAt(T,q);}),cx=0,cy=0;poly.forEach(function(q){cx+=q[0];cy+=q[1];});cx/=poly.length;cy/=poly.length;
  var nx=-ty,ny=tx;if((cx-p[0])*nx+(cy-p[1])*ny<0){nx=-nx;ny=-ny;}
  var o={x:p[0],y:p[1],tx:tx,ty:ty,nx:nx,ny:ny,sc:T.sc||1,sw:1.1};
  if(shapeHwCutAtCorner(item.cut)){var atEnd=Math.hypot(p[0]-b[0],p[1]-b[1])<Math.hypot(p[0]-a[0],p[1]-a[1]),c0=atEnd?b:a;o.x=c0[0];o.y=c0[1];if(atEnd){o.tx=-tx;o.ty=-ty;}}
  return shapeHwCutSvgOnGlass(item.cut,o);
}
