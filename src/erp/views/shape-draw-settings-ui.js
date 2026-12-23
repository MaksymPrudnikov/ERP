/* =====================================================================
   erp/views/shape-draw-settings-ui · шестерёнка «Drawing settings» в редакторе фигуры
   План правок 15.12, D2. Вид панели согласован с владельцем 16.12 (рисунок D2_шестерёнка_3_просто):
   только переключатели, без «As Data»; выделено то, что действует сейчас. Значения по умолчанию —
   в Data → Company & print → Forms → Drawing (erp/documents/drawing-form); здесь хранится только то,
   что у этого чертежа иначе (def.drawingStyle), и оно идёт на экран (shape-screen-style-ui) и на лист. Выбор, равный Data,
   не хранится. Text size и Lines — множитель к Data (S ×0,8 · L ×1,25; Thin ×0,7 · Thick ×1,4).
   Custom (рисунок D2_шестерёнка_9, согласован 16.12): в ячейке число, стрелки ▲▼ — текст шагом 1 px,
   линии шагом 0,1 px; у общей строки это числа размеров / размерных линий, у строк By kind — свой вид.
   Свой вид хранится числом (dimSize, edgeW…) и стоит поверх общего множителя.
   Единицы на экране (in / mm / in + mm, shapeUnitsRow) — здесь же.
   IN : sDraft, drawStyle, shapeNormalizeDrawStyle, shapeMetricToggleButton
   OUT: shapeDrawSetButton — шестерёнка и панель; shapeDrawSetToggle, setShapeDrawStyle,
        shapeDrawPick, shapeDrawStyleReset, shapeDrawCustomOn, shapeDrawCustomSet, shapeDrawCustomStep,
        shapeDrawKindOpen — действия панели
   ===================================================================== */
var sDrawSetOpen=false;
function shapeDrawSetToggle(){sDrawSetOpen=!sDrawSetOpen;render();}
var SHAPE_DRAW_PICKS=[
  ['units','Units',[['in','in'],['mm','mm']]],
  ['alt','Second units',[['','none'],['mm','mm'],['in','in']]],
  ['bold','Text',[[true,'Bold'],[false,'Normal']]],
  ['holeLabels','Hole Ø labels',[['group','One per size'],['each','Each hole']]]
];
/* Размер текста и толщина линий: общая строка и строки By kind. main — вид, чьё число стоит в общем Custom. */
var SHAPE_DRAW_SIZES=[
  {k:'textScale',label:'Text size',picks:[[.8,'S'],[1,'M'],[1.25,'L']],step:1,lo:8,hi:40,main:'dimSize',
   kinds:[['dimSize','Numbers',18],['noteSize','Slope notes',16],['labelSize','Edge work, radius',12],['serviceSize','Hole & service labels',14]]},
  {k:'lineScale',label:'Lines',picks:[[.7,'Thin'],[1,'Normal'],[1.4,'Thick']],step:.1,lo:.2,hi:12,main:'lineW',
   kinds:[['edgeW','Glass edge',1.9],['lineW','Dimension lines',1],['featureW','Service marks',1.5]]}
];
var sDrawCustom={},sDrawKindOpen={};
/* Дюймы с дробями и десятичные — один выбор «in». */
function shapeDrawUnitFam(v){return v==='mm'?'mm':v&&v!=='none'?'in':'';}
/* Что действует сейчас: своё у чертежа, иначе Data. */
function shapeDrawNow(k){
  var own=sDraft.drawingStyle||{},data=drawStyle();
  if(k==='units'||k==='alt')return shapeDrawUnitFam(own[k]!=null?own[k]:data[k]);
  return own[k]!=null?own[k]:data[k];
}
/* Пустое значение или то же, что в Data, не хранится. */
function setShapeDrawStyle(k,v){
  var own=Object.assign({},sDraft.drawingStyle||{});if(k==='units'||k==='alt')sShapeUnits='';
  if(v===''||v==null)delete own[k];else own[k]=v;
  own=shapeNormalizeDrawStyle(own);
  if(own)sDraft.drawingStyle=own;else delete sDraft.drawingStyle;
  render();
}
function shapeDrawPick(k,v){
  var data=drawStyle(),unit=k==='units'||k==='alt',
      same=unit?shapeDrawUnitFam(data[k])===shapeDrawUnitFam(v):data[k]===v;
  setShapeDrawStyle(k,same?'':unit?(v==='in'?'in16':v||'none'):v);
}
function shapeDrawStyleReset(){delete sDraft.drawingStyle;sShapeUnits='';sDrawCustom={};render();}
function shapeDrawGroup(g){return SHAPE_DRAW_SIZES.filter(function(x){return x.k===g;})[0];}
function shapeDrawRound(G,v){return G.step<1?Math.round(v*10)/10:Math.round(v);}
/* Число вида в Data (пусто — обычное) и на этом чертеже сейчас. */
function shapeDrawBase(kind){var d=drawStyle();return d[kind[0]]||kind[2];}
/* S / L и Thin / Thick — числа таблицы S / M / L в Data (17.12.2026), Custom — M × множитель. */
function shapeDrawPickNum(G,kind,f){return shapeDrawRound(G,drawSmlPx(drawStyle(),kind[0],kind[2],f));}
function shapeDrawNowNum(G,kind){var own=sDraft.drawingStyle||{};return own[kind[0]]!=null?own[kind[0]]:shapeDrawPickNum(G,kind,own[G.k]||1);}
/* S / M / L всей строки: свои числа видов этой строки снимаются. */
function shapeDrawScale(g,f){
  var G=shapeDrawGroup(g),own=Object.assign({},sDraft.drawingStyle||{});
  G.kinds.forEach(function(kind){delete own[kind[0]];sDrawCustom[kind[0]]=false;});sDrawCustom[g]=false;
  if(f===1)delete own[g];else own[g]=f;
  sDraft.drawingStyle=own;setShapeDrawStyle(g,own[g]);
}
/* S / M / L одного вида: число из таблицы Data; совпало с общей строкой — не хранится. */
function shapeDrawKindPick(g,k,f){
  var G=shapeDrawGroup(g),kind=G.kinds.filter(function(x){return x[0]===k;})[0],own=sDraft.drawingStyle||{},v=shapeDrawPickNum(G,kind,f);
  sDrawCustom[k]=false;setShapeDrawStyle(k,v===shapeDrawPickNum(G,kind,own[g]||1)?'':v);
}
function shapeDrawCustomOn(x){sDrawCustom[x]=true;render();}
/* Число в Custom: у общей строки — число главного вида, из него множитель для всех видов строки. */
function shapeDrawCustomSet(x,v){
  var n=Number(String(v).replace(',','.'));if(!isFinite(n)||n<=0)return render();
  var G=shapeDrawGroup(x),own=sDraft.drawingStyle||{};sDrawCustom[x]=true;
  if(G){var main=G.kinds.filter(function(k){return k[0]===G.main;})[0],sc=Math.round(Math.min(G.hi,Math.max(G.lo,n))/shapeDrawBase(main)*1000)/1000;
    own=Object.assign({},own);G.kinds.forEach(function(kind){delete own[kind[0]];});sDraft.drawingStyle=own;return setShapeDrawStyle(x,sc===1?'':sc);}
  SHAPE_DRAW_SIZES.forEach(function(g){g.kinds.forEach(function(kind){
    if(kind[0]!==x)return;var val=shapeDrawRound(g,Math.min(g.hi,Math.max(g.lo,n)));
    setShapeDrawStyle(x,val===shapeDrawPickNum(g,kind,own[g.k]||1)?'':val);});});
}
function shapeDrawCustomStep(x,dir){
  var G=shapeDrawGroup(x);
  if(G)return shapeDrawCustomSet(x,shapeDrawNowNum(G,G.kinds.filter(function(k){return k[0]===G.main;})[0])+dir*G.step);
  SHAPE_DRAW_SIZES.forEach(function(g){g.kinds.forEach(function(kind){if(kind[0]===x)shapeDrawCustomSet(x,shapeDrawNowNum(g,kind)+dir*g.step);});});
}
function shapeDrawKindOpen(g,open){sDrawKindOpen[g]=open;render();}
/* Ячейка Custom: выбрана — число со стрелками, иначе слово (или «—», когда у видов свои числа). */
function shapeDrawCustomCell(x,on,num,word){
  if(!on)return '<button type="button" class="shape-draw-custom" '+onAct('click',shapeDrawCustomOn,x)+'>'+esc(word)+'</button>';
  return '<span class="shape-draw-num on" data-draw-custom="'+x+'"><input inputmode="decimal" aria-label="Custom" value="'+esc(String(num))+'" '+onAct('change',shapeDrawCustomSet,x,EL_VALUE)+'>'+
    '<span><button type="button" title="Up" '+onAct('click',shapeDrawCustomStep,x,1)+'>▲</button><button type="button" title="Down" '+onAct('click',shapeDrawCustomStep,x,-1)+'>▼</button></span></span>';
}
function shapeDrawSizeRows(G){
  var own=sDraft.drawingStyle||{},sc=own[G.k]||1,mine=G.kinds.some(function(kind){return own[kind[0]]!=null;}),
      cust=!mine&&(sDrawCustom[G.k]||!G.picks.some(function(p){return p[0]===sc;})),
      main=G.kinds.filter(function(k){return k[0]===G.main;})[0],
      open=sDrawKindOpen[G.k]!=null?sDrawKindOpen[G.k]:mine;
  var seg='<div class="shape-draw-seg" data-draw-pick="'+G.k+'">'+G.picks.map(function(p){
    return '<button type="button" class="'+(!mine&&!cust&&p[0]===sc?'on':'')+'" '+onAct('click',shapeDrawScale,G.k,p[0])+'>'+esc(p[1])+'</button>';}).join('')+
    shapeDrawCustomCell(G.k,cust,shapeDrawNowNum(G,main),mine?'—':'Custom')+'</div>';
  var kinds=open?'<div class="shape-draw-kinds" data-draw-kinds="'+G.k+'">'+G.kinds.map(function(kind){
    var v=shapeDrawNowNum(G,kind),hit=G.picks.filter(function(p){return shapeDrawPickNum(G,kind,p[0])===v;})[0],c=sDrawCustom[kind[0]]||!hit;
    return '<div class="shape-draw-kind"><span>'+esc(kind[1])+'</span><div class="shape-draw-seg" data-draw-pick="'+kind[0]+'">'+G.picks.map(function(p){
      return '<button type="button" class="'+(!c&&hit===p?'on':'')+'" '+onAct('click',shapeDrawKindPick,G.k,kind[0],p[0])+'>'+esc(p[1])+'</button>';}).join('')+
      shapeDrawCustomCell(kind[0],c,v,'Custom')+'</div></div>';}).join('')+'</div>':'';
  return '<div class="shape-draw-row"><span>'+esc(G.label)+'</span>'+seg+'</div>'+
    '<button type="button" class="shape-draw-kind-toggle" aria-expanded="'+open+'" '+onAct('click',shapeDrawKindOpen,G.k,!open)+'>By kind '+(open?'▾':'▸')+'</button>'+kinds;
}
function shapeDrawSetPanel(metricOff){
  var row=function(p){var k=p[0],now=shapeDrawNow(k);
    return '<div class="shape-draw-row"><span>'+esc(p[1])+'</span><div class="shape-draw-seg" data-draw-pick="'+k+'">'+p[2].map(function(o){
      return '<button type="button" class="'+(now===o[0]?'on':'')+'" '+onAct('click',shapeDrawPick,k,o[0])+'>'+esc(o[1])+'</button>';}).join('')+'</div></div>';};
  return '<div class="shape-draw-panel" data-draw-panel'+(sDrawSetOpen?'':' hidden')+'>'+
    '<b>On screen</b>'+shapeUnitsRow(metricOff)+
    '<b>Drawing · screen and print</b>'+SHAPE_DRAW_PICKS.map(row).join('')+SHAPE_DRAW_SIZES.map(shapeDrawSizeRows).join('')+
    (sDraft.drawingStyle?'<button type="button" class="shape-draw-reset" '+onAct('click',shapeDrawStyleReset)+'>Reset</button>':'')+'</div>';
}
function shapeDrawSetButton(metricOff){
  var own=!!sDraft.drawingStyle;
  return '<span class="shape-draw-set"><button type="button" class="shape-draw-gear'+(sDrawSetOpen?' on':'')+(own?' own':'')+'" '+onAct('click',shapeDrawSetToggle)+
    ' title="Drawing settings" aria-label="Drawing settings" aria-expanded="'+sDrawSetOpen+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></button>'+
    shapeDrawSetPanel(metricOff)+'</span>';
}
