/* =====================================================================
   erp/views/shape-features-ui · фичи фигуры: внутренний вырез, радиус угла, штамп, Sandblast и категория Fabrication
   Добавить, поменять и удалить фичу: вырез (до центра от выбранной кромки), радиус на угол стекла, штамп (вид, свой текст,
   место), Sandblast, подложка и герметик зеркала (покрытие, сторона, размер подписи). Кромка ушла вместе с радиусом или
   вершиной — уходит и всё, что к ней привязано (обработка, припуск, лайты, подписи). Категория Fabrication — две группы:
   «Does not change the cut» и «Changes the cutting shape».
   Вынесено из view/sales/shape-ui 15.12.2026 без смены поведения; строки с несколькими командами разбиты по одной.
   IN : фигура в редакторе (sDraft.features, edgeOps, lites, drawingLayout); места меток (shape-mark-position-ui,
        shape-mark-dims-ui); карточки меток (shape-mark-cards-ui)
   OUT: addShapeFeature, setShapeFeature, setShapeFeatureAndRender, setShapeStampType, removeShapeFeature — действия;
        shapeFeatureFields, shapeFeatureSummary, shapeGeometryBodyHTML — карточки фич; shapeCutoutItemCount, shapeCutoutEditor —
        категория Fabrication; shapeForgetEdges, shapeForgetDeadRadii, shapeRadiusInheritAR, shapePruneExtraEdgeOps
   ===================================================================== */

/* Снятый угловой блок уносит с собой свои рёбра E/F/G…, но обработка кромки по
   ним оставалась в edgeOps и навсегда роняла форму в «Edge processing references
   missing edge». Убрать её из интерфейса было нечем: строки такого ребра больше
   нет. Основные стороны A/B/C/D существуют всегда и не трогаются. */
/* Кромка ушла вместе с радиусом, вершиной или угловым блоком — уходит и всё, что к ней привязано: обработка, припуск,
   Safety border, Clean cut, лайты (обработка, отступ, припуск) и подписи её на листе (владелец 11.12.2026: удалил радиус
   крестиком — фигура «Invalid Shape: Edge processing references missing edge R:BR»). Только по явному действию: пока число
   радиуса стирают, чтобы ввести новое, кромки временно нет — её обработка не трогается. */
function shapeForgetEdges(ids){
  if(!sDraft||!ids||!ids.length)return;
  var gone={};ids.forEach(function(id){if(id)gone[String(id)]=1;});
  var drop=function(map){if(map&&typeof map==='object')Object.keys(map).forEach(function(id){if(gone[id])delete map[id];});};
  drop(sDraft.edgeOps);drop(sDraft.edgeAllowances);drop(sDraft.safetyBorderEdges);shapeMiForgetEdges(Object.keys(gone));
  if(Array.isArray(sDraft.edgeClean))sDraft.edgeClean=sDraft.edgeClean.filter(function(id){return !gone[id];});
  Object.keys(sDraft.lites||{}).forEach(function(k){var l=sDraft.lites[k]||{};drop(l.edgeOps);drop(l.inset);drop(l.edgeAllowances);});
  var m=sDraft.drawingLayout;
  if(m)Object.keys(m).forEach(function(key){var id=key.replace(/\|line$/,'').replace(/^(edge|op|radius|mm:edge):/,'');if(id!==key.replace(/\|line$/,'')&&gone[id])delete m[key];});
}
/* Новый радиус после AR · All around — та же основная обработка на его дуге: у всех остальных кромок она одна (раньше
   AR ставился только на кромки, которые уже были, и дуга оставалась без обработки — проверка 11.12.2026). Clean cut — так же. */
function shapeRadiusInheritAR(vertexId){
  if(!sDraft||!vertexId||typeof shapeGroups!=='function')return;
  var rid='R:'+vertexId,others=shapeGroups().filter(function(g){return String(g.id).indexOf('R:')!==0;});if(!others.length)return;
  var prim=function(id){var op=shapeEdgeOps(sDraft,id).find(function(o){return SHAPE_PRIMARY_FINISHES.indexOf(o.type)>=0;});
  return op?op.type:'';
  };
  var t=prim(others[0].id);
  if(t&&others.every(function(g){return prim(g.id)===t;})&&!prim(rid)){if(!sDraft.edgeOps)sDraft.edgeOps={};
  sDraft.edgeOps[rid]=shapeTogglePrimaryFinish(sDraft.edgeOps[rid]||[],t,true);
  }
  if(typeof shapeEdgesAllClean==='function'&&shapeEdgesAllClean(others.map(function(g){return g.id;}))&&typeof shapeSetEdgeClean==='function')shapeSetEdgeClean([rid],true);
}
/* Радиус на вершине, которой больше нет (удалили вершину Custom, сменили угловой блок Smart), уходит со своей кромкой. */
function shapeForgetDeadRadii(){
  if(!sDraft||!Array.isArray(sDraft.features))return;
  var geo=shapeDraftGeometry(),live={};(geo.vertices||[]).forEach(function(v){live[v.id]=1;});if(!(geo.vertices||[]).length)return;
  var dead=sDraft.features.filter(function(f){return f.type==='radius'&&f.vertexId&&!live[f.vertexId];});if(!dead.length)return;
  shapeForgetEdges(dead.map(function(f){return 'R:'+f.vertexId;}));
  sDraft.features=sDraft.features.filter(function(f){return dead.indexOf(f)<0;});
}
function shapePruneExtraEdgeOps(model){
  if(!model||!model.extraEdges)return;
  var live={A:1,B:1,C:1,D:1};Object.keys(model.extraEdges).forEach(function(id){live[id]=1;});
  /* Дуга живого радиуса — тоже кромка: CNC на ней снимался при каждой отрисовке (проверка 11.12.2026). */
  (sDraft.features||[]).forEach(function(f){if(f&&f.type==='radius'&&f.vertexId)live['R:'+f.vertexId]=1;});
  var drop=function(ops){if(ops)Object.keys(ops).forEach(function(id){if(!live[id])delete ops[id];});};
  drop(sDraft.edgeOps);
  Object.keys(sDraft.lites||{}).forEach(function(key){drop((sDraft.lites[key]||{}).edgeOps);});
}
function addShapeFeature(type){
  var geo=shapeDraftGeometry(),f=newShapeFeature(type,geo);
  /* Второй радиус — на первый свободный угол: на тот же вставал сразу Invalid Shape (аудит 13.12.2026). */
  if(type==='radius'){
    var taken=(sDraft.features||[]).filter(function(x){return x&&x.type==='radius';}).map(function(x){return x.vertexId;}),
        free=(geo.vertices||[]).find(function(v){return taken.indexOf(v.id)<0;});
    if(taken.length&&!free){alert('Every corner already has a radius.');return;}
    if(free)f.vertexId=free.id;
  }
  sManufacturingOpen=true;sManufacturingSelected=null;
  if(shapeIsPointMark(f)){
    /* Все метки, кроме штампа, встают в центр стекла и расходятся, если центр
       уже занят. Штамп сохраняет своё историческое место у нижней кромки. */
    var g=shapeManufacturingGeometry(),centred=type!=='stamp';
    var point=centred?shapeFreeMarkPoint(g,shapeDefaultSandblastPoint(g),f):shapeDefaultStampPoint(g,f);
    f.x=shapeFrac16(point[0]);f.y=shapeFrac16(point[1]);
    shapeDimEntry(f.id,'h').ref=centred&&g?(point[0]<=(g.b.minX+g.b.maxX)/2?'left':'right'):'right';
    shapeDimEntry(f.id,'v').ref=centred&&g?(point[1]<=(g.b.minY+g.b.maxY)/2?'bottom':'top'):'bottom';
  }
  if(shapeIsPointMark(f)&&type!=='stamp'){
    /* Первая свободная поверхность стёкол этой формы; у зеркальных работ — первое свободное стекло. */
    var faces=type==='sandblast'?shapeMarkSurfaceList():shapeMarkGlassList(type);
    var busy=(sDraft.features||[]).filter(function(x){return x&&x.type===type;}).map(shapeMarkSurface);
    var face=faces.find(function(x){return busy.indexOf(x.n)<0;})||faces[0];
    if(face)shapeMarkSurfaceSet(f,face.n);
  }
  /* Работа на всё стекло: размеры до надписи цеху ничего не говорят — спрятаны, Show в карточке вернёт (вариант A, 22.12.2026). */
  if(shapeIsPointMark(f)&&type!=='stamp'){shapeLayoutEntry(f.id+':h').hide=true;shapeLayoutEntry(f.id+':v').hide=true;}
  /* Новое окно, радиус, штамп — открыто и с курсором в числе (11.12.2026). */
  sFeatureExpandedId=f.id;sShapeFocusCard=f.id;if(shapeIsPointMark(f))sMarksTop=f.type==='stamp'?'stamp':'surface';
  sDraft.features.push(f);if(f.type==='radius')shapeRadiusInheritAR(f.vertexId);render();
}
function setShapeFeature(i,k,v){if(sDraft.features[i])sDraft.features[i][k]=v;refreshShapeEditor();}
function setShapeFeatureAndRender(i,k,v){var f=sDraft.features[i];
if(f&&f.type==='radius'&&k==='vertexId'&&shapeRadiusRefuse(f,v,f.radius)){render();return;}
if(f&&f.type==='radius'&&k==='vertexId'&&f.vertexId&&f.vertexId!==v)shapeForgetEdges(['R:'+f.vertexId]);
if(f)f[k]=v;
if(f&&f.type==='radius'&&k==='vertexId')shapeRadiusInheritAR(v);
render();
}
/* Поверхности стёкол строки под редактором; у фигуры без заказа их нет — остаются Front / Back. */
function shapeMarkSurfaceList(){var line=shapeBridgeLine();return line?salesShapeSurfaces(line,salesBridge.liteIndex,salesSheetOrder()):[];}
function shapeMarkGlassList(type){var line=shapeBridgeLine();return line?(type==='mirrorbacker'?salesShapeBacks:salesShapeGlasses)(line,salesBridge.liteIndex,salesSheetOrder()):[];}
/* Стороны черновика — нужны, только когда на нём есть герметик зеркала. */
function shapeDraftEdges(){
  if(!sDraft||!(sDraft.features||[]).some(function(f){return f&&f.type==='mirrorsealant';}))return [];
  return shapeIsDxfSource(sDraft)?shapeDxfPhysicalEdges(sDraft):shapeDraftGeometry().edges||[];
}
/* Кнопки сторон герметика: All, Width, Height и каждая сторона. Из All щелчок по стороне — только она, следующие добавляют
   и убирают; убрали последнюю — снова все. */
function setShapeSealantEdges(i,key){
  var f=sDraft.features[i];if(!f)return;
  var s=shapeSealantSides(f,shapeDraftEdges()),ids=function(list){return list.map(function(x){return x.id;});},next=[];
  if(key==='w'||key==='h')next=ids(s.sides.filter(function(x){return x.along===key;}));
  else if(key!=='all'){next=s.all?[]:ids(s.on);var at=next.indexOf(key.slice(3));if(at<0)next.push(key.slice(3));else next.splice(at,1);}
  if(!next.length||next.length===s.sides.length)delete f.edges;else f.edges=next;
  render();
}
function shapeSealantEdgesHTML(f,i){
  var s=shapeSealantSides(f,shapeDraftEdges()),same=function(k){return !s.all&&s.on.every(function(x){return x.along===k;})&&s.on.length===s.sides.filter(function(x){return x.along===k;}).length;};
  var chip=function(key,name,on){return `<button type='button' class='sm${on?' on':''}' aria-pressed='${on}' data-seal-edge='${esc(key)}' ${onAct('click',setShapeSealantEdges,i,key)}>${esc(name)}</button>`;};
  if(s.sides.length<2)return ''; /* круг: край один */
  return `<div class='shape-seal-edges'>${chip('all','All',s.all)}${chip('w','Width',same('w'))}${chip('h','Height',same('h'))}${s.sides.map(function(x){return chip('id:'+x.id,x.name,!s.all&&s.on.indexOf(x)>=0);}).join('')}</div>`;
}
function shapeMarkSurfaceSet(f,n){f.surface=+n;f.side=n%2?'front':'back';}
function setShapeSandblastSurface(i,v){var f=sDraft.features[i];if(f)shapeMarkSurfaceSet(f,+v);render();}
function setShapeStampType(i,v){
  var f=sDraft.features[i];if(!f||f.type!=='stamp'||SHAPE_STAMP_TYPES.indexOf(v)<0)return;
  f.stampType=v;f.text=v==='OWN Stamp'?'':v;render();
}
function removeShapeFeature(i){var f=sDraft.features[i];if(f&&f.type==='radius'&&f.vertexId)shapeForgetEdges(['R:'+f.vertexId]);
  /* Вырез удалили — его фурнитура остаётся на той же стороне, но уже края стекла:
     видно в карточке, ничего не пропадает молча. */
  if(f&&f.type==='cutout')shapeManufacturingItems().forEach(function(it){if(it.cutoutId===f.id)delete it.cutoutId;});
  if(f&&sDraft.dims)delete sDraft.dims[f.id];
  if(f&&sDraft.drawingLayout)['h','v'].forEach(function(axis){delete sDraft.drawingLayout[f.id+':'+axis];});
  if(f&&sFeatureExpandedId===f.id)sFeatureExpandedId=null;
  sDraft.features.splice(i,1);
  render();
  }
function shapeFeatureFields(f,i,geo){
  function input(label,k){return `<label>${label}<input value='${esc(f[k])}' ${onAct('input',setShapeFeature,i,String(k),EL_VALUE)}></label>`;
  }
  if(f.type==='hole')return input('Diameter','diameter')+input('X from origin','x')+input('Y from origin','y')+input('Min edge clearance','minEdge');
  if(f.type==='cutout'){
    /* Вырез позиционируется ДО ЦЕНТРА, как отверстие: владелец разбирал их
       рядом и просил одинаковую привязку. В записи по-прежнему лежит нижний
       левый угол — от него строится контур реза. */
    var g=shapeManufacturingGeometry(),pos=g?shapeCutoutCenterPosition(f,g):null;
    var geoFields=pos?`<div class='shape-mi-hole-position-grid'>
      <div class='shape-mi-axis-card'><label>Horizontal reference<select ${onAct('change',shapeSetDimRef,String(f.id??''),'h',EL_VALUE)}>${shapeRefOptionsHTML('h',pos.hRef)}</select></label><label>Distance to center<input value='${esc(shapeFrac16(pos.hDistance))}' ${onAct('change',shapeSetCutoutCenter,i,'h',EL_VALUE)}><small>${shapeRefHint('h',pos.hRef)}</small></label></div>
      <div class='shape-mi-axis-card'><label>Vertical reference<select ${onAct('change',shapeSetDimRef,String(f.id??''),'v',EL_VALUE)}>${shapeRefOptionsHTML('v',pos.vRef)}</select></label><label>Distance to center<input value='${esc(shapeFrac16(pos.vDistance))}' ${onAct('change',shapeSetCutoutCenter,i,'v',EL_VALUE)}><small>${shapeRefHint('v',pos.vRef)}</small></label></div>
    </div>`:input('X from origin','x')+input('Y from origin','y');
    return geoFields+input('Width','width')+input('Height','height')+input('Corner radius','cornerRadius')+shapeDimControlsHTML(f.id,[{key:'h',label:'Horizontal'},{key:'v',label:'Vertical'}]);
  }
  if(f.type==='stamp'){
    var sg=shapeManufacturingGeometry(),sp=sg?shapeStampPosition(f,sg):null,current=shapeStampType(f);
    var options=SHAPE_STAMP_TYPES.map(function(t){return `<option value='${esc(t)}' ${current===t?'selected':''}>${esc(t)}</option>`;}).join('');
    var placement=sp?`<div class='shape-mi-hole-position-grid'>
      <div class='shape-mi-axis-card'><label>Horizontal reference<select ${onAct('change',shapeSetDimRef,String(f.id??''),'h',EL_VALUE)}>${shapeRefOptionsHTML('h',sp.hRef)}</select></label><label>Distance to center<input value='${esc(shapeFrac16(sp.hDistance))}' ${onAct('change',shapeSetStampDistance,i,'h',EL_VALUE)}><small>${shapeRefHint('h',sp.hRef)}</small></label></div>
      <div class='shape-mi-axis-card'><label>Vertical reference<select ${onAct('change',shapeSetDimRef,String(f.id??''),'v',EL_VALUE)}>${shapeRefOptionsHTML('v',sp.vRef)}</select></label><label>Distance to center<input value='${esc(shapeFrac16(sp.vDistance))}' ${onAct('change',shapeSetStampDistance,i,'v',EL_VALUE)}><small>${shapeRefHint('v',sp.vRef)}</small></label></div>
    </div>`:input('X from origin','x')+input('Y from origin','y');
    var own=current==='OWN Stamp'?`<label>Custom stamp text<input maxlength='24' value='${esc(f.text)}' placeholder='Enter stamp text' ${onAct('input',setShapeFeature,i,'text',EL_VALUE)}><small>Up to 24 characters · shown on the production drawing</small></label>`:'';
    return `<label>Stamp type<select ${onAct('change',setShapeStampType,i,EL_VALUE)}>${options}</select><small class='shape-stamp-free-note'>FREE · production drawing only</small></label>`+own+placement+shapeMarkTextSizeHTML(f,i)+shapeDimControlsHTML(f.id,[{key:'h',label:'Horizontal'},{key:'v',label:'Vertical'}]);
  }
  if(shapeIsPointMark(f)&&f.type!=='stamp'){
    var bg=shapeManufacturingGeometry(),bp=bg?shapeStampPosition(f,bg):null;
    var bPlacement=bp?`<div class='shape-mi-hole-position-grid'>
      <div class='shape-mi-axis-card'><label>Horizontal reference<select ${onAct('change',shapeSetDimRef,String(f.id??''),'h',EL_VALUE)}>${shapeRefOptionsHTML('h',bp.hRef)}</select></label><label>Distance to center<input value='${esc(shapeFrac16(bp.hDistance))}' ${onAct('change',shapeSetSandblastDistance,i,'h',EL_VALUE)}><small>${shapeRefHint('h',bp.hRef)}</small></label></div>
      <div class='shape-mi-axis-card'><label>Vertical reference<select ${onAct('change',shapeSetDimRef,String(f.id??''),'v',EL_VALUE)}>${shapeRefOptionsHTML('v',bp.vRef)}</select></label><label>Distance to center<input value='${esc(shapeFrac16(bp.vDistance))}' ${onAct('change',shapeSetSandblastDistance,i,'v',EL_VALUE)}><small>${shapeRefHint('v',bp.vRef)}</small></label></div>
    </div>`:input('X from origin','x')+input('Y from origin','y');
    /* Пескоструй спрашивает покрытие и поверхность, зеркальные работы — только
       стекло, когда их больше одного: подложка всегда сзади, герметик всегда по
       краям (владелец, 22.12.2026). */
    var sand=f.type==='sandblast',side=shapeSandblastSide(f);
    var coverageField=f.type==='sandblast'?`<label>Coverage<select ${onAct('change',setShapeFeatureAndRender,i,'coverage',EL_VALUE)}><option value='full' ${shapeSandblastCoverage(f)==='full'?'selected':''}>Full covered</option><option value='pattern' ${shapeSandblastCoverage(f)==='pattern'?'selected':''}>Pattern</option></select></label>`:'';
    var faces=sand?shapeMarkSurfaceList():[],glasses=sand?[]:shapeMarkGlassList(f.type);
    var glassOptions=glasses.map(function(x){return `<option value='${x.n}' ${[x.n,x.also].indexOf(shapeMarkSurface(f))>=0?'selected':''}>${esc(x.label)}</option>`;}).join('');
    var glassField=glasses.length>1?`<label>Glass<select data-mark-glass ${onAct('change',setShapeSandblastSurface,i,EL_VALUE)}>${glassOptions}</select></label>`:'';
    var sideField=!sand?glassField:faces.length?`<label>Surface<select data-sandblast-surface ${onAct('change',setShapeSandblastSurface,i,EL_VALUE)}>${faces.map(function(x){return `<option value='${x.n}' ${shapeMarkSurface(f)===x.n?'selected':''}>#${x.n} · Lite ${x.lite+1}</option>`;}).join('')}</select></label>`:`<label>Glass side<select ${onAct('change',setShapeFeatureAndRender,i,'side',EL_VALUE)}><option value='front' ${side==='front'?'selected':''}>Front</option><option value='back' ${side==='back'?'selected':''}>Back</option></select><small>Printed explicitly on the production drawing</small></label>`;
    return coverageField+(f.type==='mirrorsealant'?shapeSealantEdgesHTML(f,i):'')+sideField+shapeMarkTextSizeHTML(f,i)+
      bPlacement+shapeDimControlsHTML(f.id,[{key:'h',label:'Horizontal'},{key:'v',label:'Vertical'}]);
  }
  if(f.type==='radius')return `<label>Physical vertex<select ${onAct('change',setShapeFeatureAndRender,i,'vertexId',EL_VALUE)}>${(geo.vertices||[]).map(function(v){return `<option value='${esc(v.id)}' ${v.id===f.vertexId?'selected':''}>${esc(v.id+' · '+v.label)}</option>`;}).join('')}</select></label>`+`<label>Radius<input value='${esc(f.radius)}' ${onAct('input',setShapeRadiusLive,i,EL_VALUE)} ${onAct('change',setShapeRadius,i,EL_VALUE)}></label>`;
  if(f.type==='hardware')return input('Template / name','name')+`<label>Physical edge<select ${onAct('change',setShapeFeatureAndRender,i,'edgeId',EL_VALUE)}>${(function(names){return shapeEdgeGroups(geo).map(function(e){return `<option value='${esc(e.id)}' ${e.id===f.edgeId?'selected':''}>${esc((names[e.id]||e.id)+' · '+dimIn16(e.length))}</option>`;}).join('');})(shapeEdgeNames(geo))}</select></label>`+input('Distance along edge','distance')+input('Inset','inset')+input('Prep width','prepWidth')+input('Prep height','prepHeight')+input('Hole diameter','holeDia');
  return '';
}

function shapeFeatureSummary(f,geo){
  if(f.type==='hole')return 'Ø '+f.diameter+' · X '+f.x+' · Y '+f.y;
  if(f.type==='cutout')return f.width+' × '+f.height+' · X '+f.x+' · Y '+f.y;
  if(f.type==='radius')return (f.vertexId||'—')+' · R '+f.radius;
  if(f.type==='hardware')return (f.name||'Hardware')+' · '+(f.edgeId||'—')+' @ '+f.distance;
  if(f.type==='stamp')return shapeStampText(f);
  if(shapeIsPointMark(f)&&f.type!=='stamp')return shapeSurfaceMarkLabel(f);return '';
}
/* Геометрия, которая ДЕЙСТВИТЕЛЬНО меняет контур реза: внутренний вырез и
   радиусный угол. Всё остальное в этой категории — метки на чертёж. */
function shapeGeometryBodyHTML(geo){
  var titles={hole:'Legacy cutting hole',cutout:'Internal cutout',radius:'Radius corner',hardware:'Legacy hardware prep'};
  var rows=sDraft.features.map(function(f,i){return {f:f,i:i};}).filter(function(x){return !shapeIsPointMark(x.f);}),
      legacy=rows.filter(function(x){return x.f.type==='hole'||x.f.type==='hardware';}).length;
  return `<div class='shape-feature-add'><button class='sm' ${onAct('click',addShapeFeature,'cutout')}>+ Internal cutout</button>${(geo.vertices||[]).length?`<button class='sm' ${onAct('click',addShapeFeature,'radius')}>+ Radius corner</button>`:''}<span>These items are fabricated from the finished drawing after edgework.</span></div>${legacy?`<div class='validation-box warnbox compact-warning'><b>Legacy geometry items: ${legacy}</b><span>These older Hole / Hardware features are geometry-bound. Delete them unless that finished geometry is intentional.</span></div>`:''}<div class='shape-feature-list'>${rows.length?rows.slice().reverse().map(function(row){
    var f=row.f,i=row.i;
    var expanded=sFeatureExpandedId===f.id;
    return `<div class='shape-feature-card collapsed-card${expanded?' expanded':''}' data-mi-card='${esc(f.id)}'><div class='shape-feature-card-head'><button type='button' class='shape-feature-card-toggle' ${onAct('click',toggleShapeFeatureCard,String(f.id??''))}><span><b>${esc(titles[f.type]||f.type)}</b><small>${shapeCutFlagHTML(true)}<span data-raw>${esc(shapeFeatureSummary(f,geo))}</span></small></span><i>${expanded?'−':'+'}</i></button><button class='sm dl' ${onAct('click',removeShapeFeature,i)}>×</button></div>${expanded?`<div class='shape-feature-fields'>${shapeFeatureFields(f,i,geo)}</div>`:''}</div>`;
  }).join(''):'<div class="empty compact">No contour changes</div>'}</div>`;
}
/* ---------- Cutout — ОДНА категория ----------
   Решение владельца 31 августа 2026: «давай сделаем это одной категорией
   Cutout — там будут hinge clamp patch cutout radius corner», и следом «hole
   тоже туда». Цех уже считает их одной семьёй: станция FAB описана как работа
   по ТЕЛУ стекла (hole · notch · cutout · radius · hinge · clamp), в отличие
   от EDGE — работы по периметру (erp/shopfloor/data).

   Плоским списком свести нельзя, и это не оформление: половина элементов
   меняет файл раскроя, а половина нет. Перепутанная кнопка означала бы молча
   уехавший рез — деталь приедет с вырезом, которого никто не заказывал.
   Поэтому внутри категории две подписанные группы плюс метка на карточке.

   Редактор ОДИН на оба источника. У фигуры из DXF своей геометрии в ERP нет —
   контур принадлежит файлу из Fusion 360, — поэтому вторая группа там просто
   не показывается; список меток для DXF подменяет shape-production-ui. */
function shapeCutoutItemCount(){
  var external=shapeIsDxfSource(sDraft),
      annotations=shapeStampFeatures().length+shapeSurfaceMarkFeatures().length,
      marks=shapeServiceEntries().length+annotations,
      cuts=external?0:(sDraft.features||[]).filter(function(f){return !shapeIsPointMark(f);}).length;
  return marks+cuts+shapeNotchCorners().length+shapeFoundPicked(sDraft).length;
}
function shapeCutoutEditor(geo,workspace){
  var external=shapeIsDxfSource(sDraft),total=shapeCutoutItemCount();
  var body=`<div class='shape-cut-group marks'><div class='shape-cut-group-head'><b>Does not change the cut</b><small>drawing marks · paid services shown below · never enters the cutting file</small></div>${shapeMarksBodyHTML()}</div>
    ${external?'':`<div class='shape-cut-group cuts'><div class='shape-cut-group-head'><b>Changes the cutting shape</b><small>goes into cutting and to the machine</small></div>${shapeGeometryBodyHTML(geo)}</div>`}
    ${shapeManufacturingServicesHTML()}`;
  if(workspace)return `<div class='shape-cutout-workspace'>${body}</div>`;
  return `<div class='shape-subsection shape-accordion shape-cutout'><button type='button' class='shape-accordion-head' ${onAct('click',toggleShapeSection,'cutout')}><span><b>Fabrication</b><small>Hole · hardware · stamp · sandblast · cutout · radius corner</small></span><span class='shape-accordion-state'>${total?esc(total+(total===1?' item':' items')):'no items'}<i>${sManufacturingOpen?'−':'+'}</i></span></button>${sManufacturingOpen?`<div class='shape-accordion-body'>
    ${body}</div>`:''}</div>`;
}
