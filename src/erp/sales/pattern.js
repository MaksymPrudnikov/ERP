/* =====================================================================
   erp/sales/pattern  ·  Направление рисунка узорного стекла (Reeded) в строке заказа
   Куда идёт рисунок у готового стекла: ↕ вдоль высоты, ↔ вдоль ширины. Вдоль косой стороны фигуры — Pick edge: фигура ложится на неё
   (shapeLaySet), рисунок ↔.
   IN : строка заказа (line.pattern), макап и стекло Data (glassPatternOf)
   OUT: line.pattern {<лайт>: 'h'} — только то, что не ↕;
        salesPatternLites, salesPatternGet, salesPatternDeg, salesPatternSet, salesPatternText, salesPatternAny, salesPatternDrawingDeg
   Решения владельца, 22.12.2026: «он не запрещать должен, а ложить как правило, а если есть возможность, то при необходимости давать
   управлять»; «заказ как правило массовый, то и правка массовая, а не по одному стеклу»; «пусть будет колонкой и направление, потому
   что иногда по стороне для фигуры нужно изменить, если фигура не стандартная».
   Направление принадлежит узорному стеклу, а не строке: у 6CLEAR / 6REED оно одно, у 6REED / 6REED — два, у 6CLEAR его нет.
   deg — угол рисунка к ширине стекла: 0 — ↔, 90 — ↕.
   ===================================================================== */
function normalizeLinePattern(p){
 const out={};if(p&&typeof p==='object'&&!Array.isArray(p))Object.keys(p).forEach(k=>{if(/^\d$/.test(k)&&p[k]==='h')out[k]='h';});
 return Object.keys(out).length?out:null;
}
/* Узорные стёкла строки: лайт юнита; у ламината — если узорная хоть одна плита. */
function salesPatternLites(line,order){
 const o=salesOrderArg(order),m=o&&line&&salesMakeupById(o,line.makeupId);if(!m)return [];
 return (m.panes||[]).map((p,index)=>{
  const g=(p.category==='laminated'?salesLamSides(p).map(k=>glassProductById(((p.laminated||{})[k]||{}).glassProductId)):[glassProductById(p.glassProductId)]).find(x=>glassPatternOf(x));
  return g?{index,glass:g}:null;}).filter(Boolean);
}
function salesPatternAny(order){return !!order&&(order.lines||[]).some(l=>salesPatternLites(l,order).length>0);}
function salesPatternGet(line,index){return (line&&line.pattern||{})[String(index)]||'v';}
function salesPatternDeg(line,index){return salesPatternGet(line,index)==='h'?0:90;}
/* Записать направление; ↕ — умолчание и не хранится. Ответ — изменилось ли. */
function salesPatternSet(line,index,value){
 const next=normalizeLinePattern(Object.assign({},line.pattern,{[index]:value})),was=JSON.stringify(line.pattern||null);
 if(next)line.pattern=next;else delete line.pattern;return JSON.stringify(line.pattern||null)!==was;
}
/* Слова для стикера и бумаг: размер, вдоль которого идёт рисунок. */
function salesPatternText(line,index){return salesPatternGet(line,index)==='h'?'pattern along width':'pattern along height';}
/* Строка бумаги клиента: одно узорное стекло — без номера лайта. */
function salesPatternLineText(line,order){
 const l=salesPatternLites(line,order);
 return l.map(x=>(l.length>1?'Lite '+(x.index+1)+' ':'')+salesPatternText(line,x.index)).join(' · ').replace(/^p/,'P');
}
/* Угол рисунка для чертежа строки: свой лайт, иначе первое узорное стекло. Нет рисунка — null. */
function salesPatternDrawingDeg(line,order,liteIndex){
 const l=salesPatternLites(line,order);if(!l.length)return null;
 const x=liteIndex==null?l[0]:l.find(q=>q.index===+liteIndex);return x?salesPatternDeg(line,x.index):null;
}
