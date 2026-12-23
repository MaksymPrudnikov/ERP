/* =====================================================================
   erp/views/shape-screen-style-ui · чертёж на экране — с настройкой шестерёнки
   Владелец, 17.12.2026: «то что изменения в шестеренке не видно до печати —
   это не имеет смысла: я не могу управлять и двигать». Экран редактора рисует
   теми же единицами, кеглями, толщинами и Bold, что и печатный лист
   (Data → Forms → Drawing + шестерёнка этого чертежа, drawStyle). Цвета на
   экране свои: ими редактор показывает выбор и наведение. On screen → Show in
   (in / mm / in + mm, sales-shape-ui) ставит единицы поверх единиц чертежа.
   Поле числа в меню размера — в единицах чертежа: в мм показывает мм и
   набранное читает как мм; внутри фигура по-прежнему в дюймах.
   IN : drawWithStyle, dimPrintAltSvg, dimUnitText, fabParseDimStrict,
        shapeDrawnProductionSvg, sMetricDetail, shapeUnitsStyle
   OUT: shapeScreenStyleOn, shapeScreenStyledSvg — экранный чертёж;
        shapeEditUnits — поле числа в единицах чертежа
   ===================================================================== */
var SHAPE_SCREEN_UNITS='in16',sShapeScreenStyling=false;
/* Экран, не лист (extra.sheet), не Metric detail и не повторный вход. */
function shapeScreenStyleOn(extra){
  return typeof drawWithStyle==='function'&&!sShapeScreenStyling&&!sMetricDetail&&!(extra&&extra.sheet);
}
function shapeScreenStyledSvg(result,extra){
  sShapeScreenStyling=true;
  try{
    return drawWithStyle(function(st){
      SHAPE_SCREEN_UNITS=st.units||'in16';
      var svg=dimPrintAltSvg(shapeDrawnProductionSvg(result,true,extra)),a=shapeScreenStyleAttrs(st);
      if(a.cls)svg=svg.replace('class="shape-drawn-production-interactive','class="shape-drawn-production-interactive'+a.cls);
      return a.style?svg.replace('<svg ','<svg style="'+a.style+'" '):svg;
    },shapeUnitsStyle(result&&result.definition&&result.definition.drawingStyle));
  }finally{sShapeScreenStyling=false;SHAPE_SCREEN_UNITS='in16';}
}
/* Те же классы dw-* и переменные, что у листа (drawSheetRootAttrs), — без цвета, бумаги и частей листа. */
function shapeScreenStyleAttrs(st){
  var cls=[],vars=[];
  if(st.bold===false)cls.push('dw-thin');
  if(!st.bg)cls.push('dw-nobg');
  [['edge','edgeW'],['line','lineW'],['feature','featureW']].forEach(function(w){if(st[w[1]]>0){cls.push('dw-w-'+w[0]);vars.push('--dw-'+w[0]+'-w:'+st[w[1]]+'px');}});
  [['label','labelSize'],['ftext','serviceSize']].forEach(function(z){if(st[z[1]]>0){cls.push('dw-fs-'+z[0]);vars.push('--dw-'+z[0]+'-fs:'+st[z[1]]+'px');}});
  return {cls:cls.length?' '+cls.join(' '):'',style:vars.join(';')};
}
/* Поле числа (SHAPE_LAYOUT_EDIT) в единицах чертежа. Единицы берутся на момент отрисовки поля; «W x H» выреза — каждое
   число отдельно. Из мм в дюймы — до 1/10000″, дальше фигура считает как обычно. */
function shapeEditUnits(ed){
  var u=SHAPE_SCREEN_UNITS;if(!ed||!ed.apply||ed.units||u==='in16')return ed;
  var each=function(t,fn){return String(t==null?'':t).split(/(\s*[x×X*]\s*)/).map(function(p,i){return i%2||!String(p).trim()?p:fn(String(p).trim());}).join('');};
  var show=function(p){var r=fabParseDimStrict(p);return r.ok?dimUnitText(r.v,u,false):p;};
  var read=function(p){var n=Number(p.replace(',','.'));return u==='mm'&&isFinite(n)?String(Math.round(n/25.4*10000)/10000):p;};
  var apply=ed.apply;
  ed.value=each(ed.value,show);ed.apply=function(t){return apply(each(t,read));};ed.units=u;
  return ed;
}
