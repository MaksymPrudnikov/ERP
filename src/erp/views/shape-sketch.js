/* =====================================================================
   view/shape-sketch
   2D sketch в окне Shape: открыть чертёж, сохранить его в фигуру.
   IN : фигура в редакторе (sDraft), окно чертежа (view/shape-sketch-ui),
        контур и перенос кромок (shape/sketch-source)
   OUT: shapeSketchOpen, shapeSketchClose, shapeSketchFileRow, shapeSketchHere
   Отверстия чертежа (Hole) идут в фигуру отверстиями из файла; фигура ложится
   на кромку (view/shape-lay-edge-ui, владелец 17.12.2026).

   Новый чертёж пустой (владелец, 03.12.2026: «зашёл строить новую фигуру, мне
   нужна пустота»). Save кладёт контур туда же, где
   лежит контур DXF, поэтому рез, бордер, цена, стикер и станок считаются
   теми же функциями; кромки и фурнитура остаются на своих линиях.
   На телефоне не чертят (владелец, 04.12.2026: «каждое касание сразу создавало
   линию… для телефона такая опция не нужна»): готовую фигуру и её чертёж видно;
   окно ПК сузили до телефона — окно закрывается, как по Cancel.
   ===================================================================== */
let shapeSketchWin=null;
/* Единицы нового чертежа — как в прошлый раз (переключатель in | mm в углу окна). */
let shapeSketchUnitsLast='in';
function shapeSketchClose(){
  if(!shapeSketchWin)return;
  shapeSketchPhoneWatch(false);
  shapeSketchWin.app.close();shapeSketchWin.root.remove();shapeSketchWin=null;document.body.classList.remove('sk-open');
}
/* Экран стал телефоном (сузили окно ПК) — окно закрывается, как по Cancel: с вопросом, если чертёж правили (аудит 04.12.2026). */
function shapeSketchPhone(){if(shapeSketchWin&&!shapeSketchHere())shapeSketchWin.app.cancel();}
let shapeSketchPhoneMq=null;
function shapeSketchPhoneWatch(on){
  if(!shapeSketchPhoneMq&&typeof MOBILE_QUERY==='string'&&window.matchMedia)shapeSketchPhoneMq=window.matchMedia(MOBILE_QUERY);
  var mq=shapeSketchPhoneMq;if(!mq)return;
  if(mq.addEventListener)mq[on?'addEventListener':'removeEventListener']('change',shapeSketchPhone);else mq[on?'addListener':'removeListener'](shapeSketchPhone);
}
/* Чертят на ПК и планшете; на телефоне готовый чертёж только смотрят (mobilePhone). */
function shapeSketchHere(){return !(typeof mobilePhone==='function'&&mobilePhone());}
function shapeSketchOpen(){
  if(!sDraft||shapeSketchWin||!shapeSketchHere())return;
  var own=shapeIsSketch(sDraft),sketch=own?shapeNormalizeSource(sDraft.source).sketch:ShapeSketch.empty();
  if(!own&&shapeSketchUnitsLast==='mm')sketch.u='mm';
  var root=document.createElement('div');root.className='sk';root.setAttribute('role','dialog');root.setAttribute('aria-label','2D sketch');
  /* Клавиши — чертежу: список Shape type под окном от буквы менял бы фигуру. */
  if(document.activeElement)document.activeElement.blur();
  document.body.appendChild(root);document.body.classList.add('sk-open');
  shapeSketchWin={root:root,app:shapeSketchMount(root,{sketch:sketch,title:'2D Sketch',
    onCancel:function(changed){if(changed&&!confirm('Discard the changes?'))return;shapeSketchClose();render();},
    onSave:shapeSketchSave})};
  shapeSketchPhoneWatch(true);
}
/* Метки — на свои отступы в новой фигуре; Pick идёт за своей кромкой. Вернёт, сколько Pick потеряно. */
function shapeSketchHold(snap){var picks=shapeMarkPicks(snap);shapeApplyMarkAnchors(snap);return picks.lost;}
function shapeSketchSave(sketch){
  var made=shapeSketchPreview(sketch);if(!made.ok){alert(made.error);return;}
  var own=shapeIsSketch(sDraft),old=own?shapeNormalizeSource(sDraft.source):null,now={kind:'dxf',fileName:SHAPE_SKETCH_NAME,preview:made.preview};
  /* Сравнение — с контуром как нарисовано: фигура могла лечь на кромку (shape-lay-edge-ui). */
  var same=own&&ShapeModule.dxfTopologyFingerprint(shapeLayDrawnPreview(old))===ShapeModule.dxfTopologyFingerprint(now),lost=0;
  if(!own&&shapeProdHasGeometryBoundData()&&!confirm('The sketch replaces this shape. Edge processing, holes and hardware will be cleared. Continue?'))return;
  /* Отверстия карточки и метки держат отступ от той стороны, от которой его ввели (владелец, 28.12.2026). Отверстия самого чертежа стоят, как
     нарисованы; повёрнутая фигура — как раньше, вместе со стеклом. */
  var straight=function(lay){return !lay||shapeLaySame(lay,shapeLayIdentity());},hold=own&&straight(old.lay)?shapeCaptureMarkAnchors():null;
  if(hold)shapeManufacturingItems().forEach(function(it){if(it.fromFile)delete hold.holes[it.id];});
  /* Отверстия из карточки встают на то же место стекла; новая фигура ложится на кромку сама (Auto). */
  var found=own?shapeFoundMemo(sDraft):[],picks=own?shapeRefPickMark():{},keepHoles=own?shapeLaySketchKeep(old):[],layMode=own?(old.lay?old.lay.mode:'drawn'):shapePatternDeg()!=null?'drawn':'auto',layEdge=own&&old.lay?old.lay.edge:0,layGone=false;
  if(!own){shapeProdClearGeometryBoundData();sDraft.notchCut='chord';}
  else lost=shapeSketchMoveEdges(sDraft,shapeSketchEdgeMap(old.keys,made.keys));
  /* Pick edge — кромка, а не её порядковый номер: после радиуса или среза на другом углу номера сдвигались, и фигура ложилась на чужую
     (аудит 22.12.2026, №12). Кромки больше нет — Auto, с сообщением. */
  if(own&&layMode==='edge'){
    var seg=(old.preview.segments||[]).findIndex(function(s){return s.at===layEdge;}),to=shapeSketchEdgeMap(old.keys,made.keys)['seg'+(seg+1)],now2=to&&made.preview.segments[+to.slice(3)-1];
    if(seg>=0&&now2&&now2.kind==='line')layEdge=now2.at;else{layMode='auto';layEdge=0;layGone=true;}
  }
  shapeSketchAngles(old,sketch,made.keys);
  sDraft.source={kind:'dxf',fileName:SHAPE_SKETCH_NAME,fileSize:0,uploadedAt:same?old.uploadedAt:new Date().toISOString(),note:String(sDraft.source&&sDraft.source.note||''),preview:made.preview,sketch:sketch,keys:made.keys};
  sDraft.w=frac64(made.preview.width16/16);sDraft.h=frac64(made.preview.height16/16);
  var outside=shapeLaySketchHoles(sketch,made,keepHoles),layMsg=shapeLayAdopt(sDraft,layMode,layEdge,own?old.lay:null),unpicked=hold&&straight(sDraft.source.lay)?shapeSketchHold(hold):shapeRefPickFollow(picks),unfound=shapeFoundFollow(sDraft,found);
  sManufacturingPlace=null;if(sManufacturingSelected&&!shapeManufacturingItems().some(function(o){return o.id===sManufacturingSelected;}))sManufacturingSelected=null;
  shapeProdSelectedEdgeId=null;sView='production';sSourceOpen=false;
  shapeSketchClose();render();
  var notes=[];if(lost)notes.push(lost+(lost>1?' edge settings or hardware marks were':' edge setting or hardware mark was')+' on a removed side and cleared.');
  if(unfound)notes.push(unfound+(unfound>1?' works':' work')+' of a removed cut left Services.');
  if(outside)notes.push(outside+(outside>1?' holes are':' hole is')+' outside the glass and not added.');if(unpicked)notes.push(shapeRefPickLost(unpicked));if(layMsg)notes.push(layMsg);if(layGone)notes.push('The edge the shape lay on is gone. Orientation is Auto now.');
  if(notes.length)alert(notes.join(' '));
}
/* Угол, включённый в чертеже, стоит и на чертеже цеха; выключенный уходит. */
function shapeSketchAngles(old,sketch,keys){
  var pre='in:litedxf:angle:',on=shapeSketchAngleKeys(sketch,keys),layout=Object.assign({},sDraft.drawingLayout||{});
  var was=old?shapeSketchAngleKeys(old.sketch,old.keys):[],map=old?shapeSketchEdgeMap(old.keys,keys):{};
  was.forEach(function(pair){var k=pre+pair.split('~').map(function(id){return map[id];}).join('~');if(on.indexOf(k.slice(pre.length))<0)delete layout[k];});
  on.forEach(function(pair){layout[pre+pair]=Object.assign({},layout[pre+pair],{show:true});});
  if(Object.keys(layout).length||sDraft.drawingLayout)sDraft.drawingLayout=layout;
}
function shapeSketchFileRow(){
  return `<div class='shape-prod-source-line'><span class='shape-src-nm'>${esc(SHAPE_SKETCH_NAME)}</span><span class='sp'></span>${shapeSketchHere()?`<button type='button' ${onAct('click',shapeSketchOpen)}>Edit</button>`:''}<button type='button' ${onAct('click',removeShapeDxf)}>Remove</button><input id='shape_prod_dxf_pick' type='file' accept='.dxf,application/dxf' hidden ${onAct('change',shapeAttachDxf,EL)}></div>`;
}
