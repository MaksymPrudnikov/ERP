/* =====================================================================
   erp/views/shape-draw-settings-ui · шестерёнка «Drawing settings» в редакторе фигуры
   План правок 15.12, D2 (решение владельца 15.12): иконка между Cutting Shape и Print
   заменена шестерёнкой, в ней — настройки вида чертежа. Значения по умолчанию — в Data →
   Company & print → Forms → Drawing (erp/documents/drawing-form); здесь — только то, что
   у этого чертежа иначе, оно хранится в фигуре (def.drawingStyle) и идёт на печатный лист.
   Пустое поле — как в Data. Metric detail (мм и углы на экране) переехал сюда же.
   Hole Ø labels — подпись диаметра одна на размер (D3, shape-mark-drawing-ui) или у каждого; она видна и на экране.
   Bold — весь текст листа жирный или обычный (класс dw-thin, как в Data).
   IN : sDraft, drawStyle, DRAW_UNITS, DRAW_TEXT, DRAW_LINES, shapeMetricToggleButton
   OUT: shapeDrawSetButton — шестерёнка и панель; shapeDrawSetToggle, setShapeDrawStyle,
        shapeDrawStyleReset — действия панели
   ===================================================================== */
var sDrawSetOpen=false;
function shapeDrawSetToggle(){sDrawSetOpen=!sDrawSetOpen;render();}
/* Пустое значение или то же, что в Data, не хранится. */
function setShapeDrawStyle(k,v){
  var redraw=k==='holeLabels';
  var own=Object.assign({},sDraft.drawingStyle||{});
  v=v==null?'':String(v).trim();
  if(v==='')delete own[k];else own[k]=k==='bold'?v==='on':['units','alt','holeLabels'].indexOf(k)>=0?v:Number(v);
  own=shapeNormalizeDrawStyle(own);
  if(own)sDraft.drawingStyle=own;else delete sDraft.drawingStyle;
  if(redraw)render();
}
function shapeDrawStyleReset(){delete sDraft.drawingStyle;render();}
function shapeDrawSetPanel(metricOff){
  var data=drawStyle(),own=sDraft.drawingStyle||{},unitName=function(v){var u=DRAW_UNITS.concat([['group','One per size'],['each','At every hole']]).find(function(x){return x[0]===v;});return u?u[1]:'None';};
  var boldNow=own.bold==null?'':own.bold?'on':'off';
  var opt=function(v,l,cur){return '<option value="'+v+'"'+(cur===v?' selected':'')+'>'+esc(l)+'</option>';};
  var sel=function(k,list){var cur=own[k]==null?'':own[k];
    return '<select data-draw-own="'+k+'" '+onAct('change',setShapeDrawStyle,k,EL_VALUE)+'>'+opt('','As Data · '+unitName(data[k]),cur)+list.map(function(u){return opt(u[0],u[1],cur);}).join('')+'</select>';};
  var num=function(k,label,now){var d=data[k]||now;
    return '<label><span>'+esc(label)+'</span><input inputmode="decimal" data-draw-own="'+k+'" placeholder="'+d+'" title="Empty — as Data ('+d+')" value="'+(own[k]==null?'':own[k])+'" '+onAct('change',setShapeDrawStyle,k,EL_VALUE)+'></label>';};
  return '<div class="shape-draw-panel" data-draw-panel'+(sDrawSetOpen?'':' hidden')+'>'+
    '<b>On screen</b>'+shapeMetricToggleButton(metricOff)+
    '<b>Printed sheet · this drawing</b><small>Empty — as Data → Forms → Drawing</small>'+
    '<label><span>Units</span>'+sel('units',DRAW_UNITS)+'</label>'+
    '<label><span>Second units</span>'+sel('alt',[['none','None']].concat(DRAW_UNITS))+'</label>'+
    '<label><span>Text</span><select data-draw-own="bold" '+onAct('change',setShapeDrawStyle,'bold',EL_VALUE)+'>'+opt('','As Data · '+(data.bold?'Bold':'Regular'),boldNow)+opt('on','Bold',boldNow)+opt('off','Regular',boldNow)+'</select></label>'+
    '<label><span>Hole Ø labels</span>'+sel('holeLabels',[['group','One per size'],['each','At every hole']])+'</label>'+
    '<i>Text size, px</i>'+DRAW_TEXT.map(function(t){return num(t[0],t[1],t[2]);}).join('')+
    '<i>Line width, px</i>'+DRAW_LINES.map(function(t){return num(t[0],t[1],t[2]);}).join('')+
    '<button type="button" class="shape-draw-reset" '+(sDraft.drawingStyle?'':'disabled ')+onAct('click',shapeDrawStyleReset)+'>Reset to Data</button></div>';
}
function shapeDrawSetButton(metricOff){
  var own=!!sDraft.drawingStyle;
  return '<span class="shape-draw-set"><button type="button" class="shape-draw-gear'+(sDrawSetOpen?' on':'')+(own?' own':'')+'" '+onAct('click',shapeDrawSetToggle)+
    ' title="Drawing settings" aria-label="Drawing settings" aria-expanded="'+sDrawSetOpen+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></button>'+
    shapeDrawSetPanel(metricOff)+'</span>';
}
