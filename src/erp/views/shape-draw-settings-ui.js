/* =====================================================================
   erp/views/shape-draw-settings-ui · шестерёнка «Drawing settings» в редакторе фигуры
   План правок 15.12, D2. Вид панели согласован с владельцем 16.12 (рисунок D2_шестерёнка_3_просто):
   только переключатели, без «As Data»; выделено то, что действует сейчас. Значения по умолчанию —
   в Data → Company & print → Forms → Drawing (erp/documents/drawing-form); здесь хранится только то,
   что у этого чертежа иначе (def.drawingStyle), и оно идёт на печатный лист. Выбор, равный Data,
   не хранится. Text size и Lines — множитель к Data (S ×0,8 · L ×1,25; Thin ×0,7 · Thick ×1,4).
   Metric detail (мм и углы на экране) — здесь же.
   IN : sDraft, drawStyle, shapeNormalizeDrawStyle, shapeMetricToggleButton
   OUT: shapeDrawSetButton — шестерёнка и панель; shapeDrawSetToggle, setShapeDrawStyle,
        shapeDrawPick, shapeDrawStyleReset — действия панели
   ===================================================================== */
var sDrawSetOpen=false;
function shapeDrawSetToggle(){sDrawSetOpen=!sDrawSetOpen;render();}
var SHAPE_DRAW_PICKS=[
  ['units','Units',[['in','in'],['mm','mm']]],
  ['alt','Second units',[['','none'],['mm','mm'],['in','in']]],
  ['bold','Text',[[true,'Bold'],[false,'Normal']]],
  ['holeLabels','Hole Ø labels',[['group','One per size'],['each','Each hole']]],
  ['textScale','Text size',[[.8,'S'],[1,'M'],[1.25,'L']]],
  ['lineScale','Lines',[[.7,'Thin'],[1,'Normal'],[1.4,'Thick']]]
];
/* Дюймы с дробями и десятичные — один выбор «in». */
function shapeDrawUnitFam(v){return v==='mm'?'mm':v&&v!=='none'?'in':'';}
/* Что действует сейчас: своё у чертежа, иначе Data. */
function shapeDrawNow(k){
  var own=sDraft.drawingStyle||{},data=drawStyle();
  if(k==='units'||k==='alt')return shapeDrawUnitFam(own[k]!=null?own[k]:data[k]);
  if(k==='textScale'||k==='lineScale')return own[k]||1;
  return own[k]!=null?own[k]:data[k];
}
/* Пустое значение или то же, что в Data, не хранится. */
function setShapeDrawStyle(k,v){
  var own=Object.assign({},sDraft.drawingStyle||{});
  if(v===''||v==null)delete own[k];else own[k]=v;
  own=shapeNormalizeDrawStyle(own);
  if(own)sDraft.drawingStyle=own;else delete sDraft.drawingStyle;
  render();
}
function shapeDrawPick(k,v){
  var data=drawStyle(),unit=k==='units'||k==='alt',
      same=unit?shapeDrawUnitFam(data[k])===shapeDrawUnitFam(v):k==='textScale'||k==='lineScale'?v===1:data[k]===v;
  setShapeDrawStyle(k,same?'':unit?(v==='in'?'in16':v||'none'):v);
}
function shapeDrawStyleReset(){delete sDraft.drawingStyle;render();}
function shapeDrawSetPanel(metricOff){
  var row=function(p){var k=p[0],now=shapeDrawNow(k);
    return '<div class="shape-draw-row"><span>'+esc(p[1])+'</span><div class="shape-draw-seg" data-draw-pick="'+k+'">'+p[2].map(function(o){
      return '<button type="button" class="'+(now===o[0]?'on':'')+'" '+onAct('click',shapeDrawPick,k,o[0])+'>'+esc(o[1])+'</button>';}).join('')+'</div></div>';};
  return '<div class="shape-draw-panel" data-draw-panel'+(sDrawSetOpen?'':' hidden')+'>'+
    '<b>On screen</b>'+shapeMetricToggleButton(metricOff)+
    '<b>Printed sheet</b>'+SHAPE_DRAW_PICKS.map(row).join('')+
    (sDraft.drawingStyle?'<button type="button" class="shape-draw-reset" '+onAct('click',shapeDrawStyleReset)+'>Reset</button>':'')+'</div>';
}
function shapeDrawSetButton(metricOff){
  var own=!!sDraft.drawingStyle;
  return '<span class="shape-draw-set"><button type="button" class="shape-draw-gear'+(sDrawSetOpen?' on':'')+(own?' own':'')+'" '+onAct('click',shapeDrawSetToggle)+
    ' title="Drawing settings" aria-label="Drawing settings" aria-expanded="'+sDrawSetOpen+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></button>'+
    shapeDrawSetPanel(metricOff)+'</span>';
}
