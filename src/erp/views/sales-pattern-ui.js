/* =====================================================================
   erp/views/sales-pattern-ui  ·  Колонка Direction в строках заказа и рисунок на чертеже
   Стрелка у каждого узорного стекла строки: щелчок — ↕ / ↔ у строки или у всех отмеченных; кнопки ↕ ↔ в шапке — отмеченным, без отметок — всем строкам.
   IN : erp/sales/pattern, выбор строк (soSelectedLines), чертёж фигуры (sDraft, salesBridge)
   OUT: salesPatternCell, salesPatternHead, salesPatternFlip, salesPatternSetAll, salesPatternHeadSync, shapePatternRibs, shapePatternDeg,
        shapePatternPut, shapePatternRowHTML, shapePatternSaved
   Владелец, 22.12.2026: «для массового много текста, можем сделать как-то лаконично» — стрелки без слов.
   ===================================================================== */
/* Одна стрелка на все места, для ширины — повёрнутая (владелец, 22.12.2026). Рисунок, а не знак шрифта: у ↔ другая толщина, а ↕ сидит
   ниже середины кнопки («сделай всё по центру»). */
function salesPatternArrow(deg){return `<svg class="so-dir" viewBox="0 0 16 16" aria-hidden="true"><path ${deg===0?'transform="rotate(90 8 8)" ':''}d="M8 1.8V14.2M5 4.8L8 1.8L11 4.8M5 11.2L8 14.2L11 11.2"/></svg>`;}
function salesPatternCell(line){
 return `<td class="so-dir-cell">${salesPatternLites(line).map(x=>{const v=salesPatternGet(line,x.index);
  return `<button type="button" class="so-dir-btn${v==='h'?' h':''}" data-pattern-lite="${x.index}" aria-label="Lite ${x.index+1}: ${esc(salesPatternText(line,x.index))}" title="${esc(salesPatternText(line,x.index))}" ${onAct('click',salesPatternFlip,String(line.id??''),x.index)}>${salesPatternArrow(salesPatternDeg(line,x.index))}</button>`;}).join('')}</td>`;
}
/* Одно значение всем: у строки с одним узорным стеклом — ему, с двумя — стеклу того же номера. Строка в батче не меняется. */
function salesPatternApply(lines,index,value){
 const done=lines.filter(l=>{if(salesLineLocked(l))return false;const x=salesPatternLites(l),one=x.length===1?x[0]:x.find(q=>q.index===index);return !!one&&salesPatternSet(l,one.index,value);});
 if(!done.length)return 0;touch();
 done.forEach(l=>{const td=document.querySelector('tr[data-metrics-line-id="'+CSS.escape(l.id)+'"] td.so-dir-cell');if(td)td.outerHTML=salesLineColTag(salesPatternCell(l),'direction');});
 salesPatternHeadSync();return done.length;
}
function salesPatternFlip(lineId,index){
 const line=soDraft&&soDraft.lines.find(l=>l.id===lineId);if(!line||salesOrderReadOnly(soDraft)||salesLockedLineGuard(line))return;
 const value=salesPatternGet(line,index)==='v'?'h':'v';
 salesPatternApply(soSelectedLines.has(lineId)?salesServiceVisibleSelected():[line],index,value);
}

/* ---------- Массово: шапка колонки ---------- */
/* Кнопки ↕ ↔ в шапке — на отмеченные строки, без отметок — на все видимые (фильтр строк; владелец, 22.12.2026: «если управление в колонке, то это
   отлично»). Залита та, что уже стоит у всех. */
function salesPatternHeadLines(){const on=salesServiceVisibleSelected();return (on.length?on:salesServiceFilteredEntries().map(x=>x.line)).filter(l=>!salesLineLocked(l)&&salesPatternLites(l).length);}
function salesPatternHead(){
 const lines=salesPatternHeadLines(),v=[...new Set(lines.flatMap(l=>salesPatternLites(l).map(x=>salesPatternGet(l,x.index))))],to=salesServiceVisibleSelected().length?'selected lines':'all lines';
 return [['v',90,'height'],['h',0,'width']].map(([k,t,n])=>`<button type="button" class="so-dir-set${v.length===1&&v[0]===k?' on':''}" data-pattern-set="${k}" title="Along ${n} · ${to}" aria-label="Along ${n}, ${to}" ${lines.length&&!salesOrderReadOnly(soDraft)?'':'disabled'} ${onAct('click',salesPatternSetAll,k)}>${salesPatternArrow(t)}</button>`).join('');
}
function salesPatternHeadSync(){const h=document.querySelector('[data-pattern-head]');if(h)h.innerHTML=salesPatternHead();}
function salesPatternSetAll(value){
 if(!soDraft||salesOrderReadOnly(soDraft))return;let n=0;
 salesPatternHeadLines().forEach(l=>salesPatternLites(l).forEach(x=>{if(salesPatternSet(l,x.index,value))n++;}));if(n){touch();render();}
}

/* ---------- Чертёж ---------- */
/* Рёбра линиями внутри стекла: один и тот же слой на экране, в Work order и на печати чертежа. deg — угол к ширине. Линии обрезаны
   и по габариту стекла: лист печати меряет чертёж getBBox, а он срезанного clip-path не видит. */
let shapePatternSeq=0;
function shapePatternRibs(svg,deg){
 if(deg==null)return svg;const m=/<path class=["']shape-sheet-glass["'] d=["']([^"']+)["'][^>]*\/>/.exec(svg);if(!m)return svg;
 const n=(m[1].match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/gi)||[]).map(Number),xs=n.filter((v,i)=>i%2===0),ys=n.filter((v,i)=>i%2===1);if(xs.length<3)return svg;
 const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),t=deg*Math.PI/180,u=[Math.cos(t),-Math.sin(t)],v=[-u[1],u[0]],cx=(x0+x1)/2,cy=(y0+y1)/2,R=Math.hypot(x1-x0,y1-y0)/2,step=Math.max(6,Math.min(x1-x0,y1-y0)/26);
 let lines='';for(let k=-Math.floor(R/step);k<=R/step;k++){
  const p=[cx+v[0]*k*step,cy+v[1]*k*step];let a=-R*2,b=R*2;
  [[u[0],x0-p[0],x1-p[0]],[u[1],y0-p[1],y1-p[1]]].forEach(([d,lo,hi])=>{if(Math.abs(d)<1e-9){if(lo>0||hi<0)b=a;return;}const q=[lo/d,hi/d].sort((x,y)=>x-y);a=Math.max(a,q[0]);b=Math.min(b,q[1]);});
  if(b-a>1)lines+=`<line x1="${(p[0]+u[0]*a).toFixed(1)}" y1="${(p[1]+u[1]*a).toFixed(1)}" x2="${(p[0]+u[0]*b).toFixed(1)}" y2="${(p[1]+u[1]*b).toFixed(1)}"/>`;
 }
 const id='shapeRib'+(++shapePatternSeq);
 return svg.replace(m[0],m[0]+`<clipPath id="${id}"><path d="${m[1]}"/></clipPath><g class="shape-pattern" clip-path="url(#${id})">${lines}</g>`);
}
/* Правка в окне фигуры живёт до Save: Cancel ничего не меняет. {<лайт>: 'h'}. */
let sPatternEdit=null;
function shapePatternLines(){const line=typeof shapeBridgeLine==='function'?shapeBridgeLine():null;return line?{line,order:salesSheetOrder()}:null;}
function shapePatternView(){const x=shapePatternLines();return x?sPatternEdit&&sDraft?Object.assign({},x,{line:Object.assign({},x.line,{pattern:sPatternEdit})}):x:null;}
/* Угол рисунка у чертежа на экране или листе; нет узорного стекла — null. */
function shapePatternDeg(){
 const x=shapePatternView();if(!x)return null;const lite=typeof salesBridge!=='undefined'&&salesBridge&&salesBridge.liteIndex!=null?salesBridge.liteIndex:null;
 return salesPatternDrawingDeg(x.line,x.order,lite);
}
/* index null — всем узорным стёклам юнита. */
function shapePatternPut(index,value){
 const x=shapePatternView();if(!x)return;const next=Object.assign({},x.line.pattern);
 salesPatternLites(x.line,x.order).forEach(l=>{if(index==null||l.index===index)next[l.index]=value;});sPatternEdit=normalizeLinePattern(next)||{};
}
/* Pick edge — готовая кладка на сторону (Orientation): фигура поворачивается этой стороной вниз, рисунок идёт вдоль неё, рез и ft² — по
   лежащей фигуре. ↕ и ↔ возвращают фигуру, как нарисована; фигура у стёкол юнита одна, поэтому и рисунок тогда меняется у всех. */
function shapePatternChoose(index,mode){
 if(mode==='edge')return shapeLayChoose('edge');
 sLayPick=false;const laid=shapeIsDxfSource(sDraft)&&shapeLayModeOf(sDraft)!=='drawn',r=laid?shapeLaySet(sDraft,'drawn',0):{ok:true};
 if(r.ok)shapePatternPut(laid?null:index,mode);render();if(!r.ok&&r.msg)alert(r.msg);
}
/* На месте Orientation: у узорного стекла, как лечь на лист, решает рисунок. Два узорных стекла — две строки. Готовые формы на сторону не
   кладутся — у них ↕ и ↔. */
function shapePatternRowHTML(){
 const x=shapePatternView();if(!x||!sDraft)return '';const lites=salesPatternLites(x.line,x.order),own=shapeIsDxfSource(sDraft),edge=own&&(sLayPick||shapeLayModeOf(sDraft)==='edge');
 return lites.map(l=>{const v=edge?'edge':salesPatternGet(x.line,l.index);
  return `<div class='shape-lay-row' data-shape-pattern='${l.index}'><label>Direction${lites.length>1?' · Lite '+(l.index+1):''}</label><span class='shape-lay-seg'>${[['v',salesPatternArrow(90),'Along height'],['h',salesPatternArrow(0),'Along width']].concat(own?[['edge','Pick edge','Along an edge']]:[]).map(o=>`<button type='button'${v===o[0]?" class='on'":''} aria-label='${o[2]}' title='${o[2]}' ${onAct('click',shapePatternChoose,l.index,o[0])}>${o[1]}</button>`).join('')}</span>${sLayPick?`<small>Tap the edge the pattern follows</small>`:''}</div>`;}).join('');
}
/* Save фигуры — правка уходит в строку. */
function shapePatternSaved(line){
 const next=sPatternEdit&&normalizeLinePattern(sPatternEdit),was=!!sPatternEdit;sPatternEdit=null;if(!was||!line)return;
 if(next)line.pattern=next;else delete line.pattern;
}
