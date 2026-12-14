/* =====================================================================
   erp/views/shape-edge-matrix-ui · таблица сторон A B C D и углы Smart Shape
   Левая колонка окна Shape: длина, уклон и локти каждой стороны, выбор угловых блоков вокруг маленькой фигуры, размеры
   кромок углового блока. Здесь же поля габарита (Width, Height) для форм без такой таблицы и красная подсветка неверных
   чисел. Только поля: запись в фигуру (setShapeSimple, setShapeElbow, setShapeCorner…) и геометрия — не здесь.
   Вынесено из view/sales/shape-ui 14.12.2026 без смены поведения.
   IN : фигура в редакторе (sDraft, shapeDraftResult — view/sales/shape-ui), её же функции записи
   OUT: shapeSmartVisual, shapeEdgeMatrix, shapeNotchMatrix, shapeCornerSectionsVisible — блоки Smart Shape;
        shapeMasterSizeFields — габарит остальных форм; shapeMiniPreview, shapeOutageIcon, shapeCEffective,
        shapeMarkFields — обновление без полной перерисовки (refreshShapeEditor)
   ===================================================================== */

/* ---------- Матрица Edge ----------
   Одна таблица на все стороны: колонка = ребро, строка = параметр. Так видно
   всю фигуру разом, а не четыре отдельные карточки. Цвет буквы совпадает
   с цветом ребра на чертеже — опознание идёт по цвету, а не по подписи. */
function shapeEdgeIsVert(e){return e==='A'||e==='C';}
/* Цвет стороны на экране редактора. Цвета сторон подобраны для белой бумаги;
   в тёмной теме к ним подмешан светлый текст (--edge-mix), иначе синюю A и
   лиловую D не видно на тёмном. Чертёж и печать берут shapeEdgeColor как есть. */
function shapeEdgeInk(e){return 'color-mix(in srgb,'+shapeEdgeColor(e)+' var(--edge-mix),var(--text))';}
/* Превью формы выноса: прямое ребро, простой уклон или локоть. */
function shapeOutageIcon(edge){
  var m=sDraft.smart,s=m[edge]||{},vert=shapeEdgeIsVert(edge);
  var W=44,H=30,pad=5,col=shapeEdgeInk(edge),d;
  function seg(x1,y1,x2,y2){
    return '<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'"'
      +' style="stroke:'+col+'" stroke-width="1.8" stroke-linecap="round"/>';
  }
  /* Простого уклона у D нет: без локтей её форма целиком задана концами, и
     выбирать нечего — рисуем прямую. С локтями показываем заданный излом;
     уход второго отрезка выводится, поэтому в превью он идёт ровно. */
  if(edge==='D'&&!m.elbowsOn){
    d=seg(pad,H/2,W-pad,H/2);
    return `<svg viewBox='0 0 ${W} ${H}' class='outage-icon'>${d}</svg>`;
  }
  var o=ssNN(s.out),lean=o>0?7:0;
  if(m.elbowsOn){
    var E=s.elbow||{},M=ssMode(E.mode)||{s1:0,s2:0};
    var h=ssNN(E.elbowLen),to=ssNN(E.to),past=ssNN(E.past);
    var a=to>0?M.s1*6:0,b=a+(past>0?M.s2*6:0),mid=h>0?0.45:1;
    if(vert){
      var elbowY=pad+(H-2*pad)*mid;
      d=seg(W/2+a,pad,W/2+(h>0?a:b),elbowY);
      if(h>0)d+=seg(W/2+a,elbowY,W/2+b,H-pad);
    }else{
      var elbowX=pad+(W-2*pad)*mid;
      d=seg(pad,H/2-a,elbowX,H/2-(h>0?a:b));
      if(h>0)d+=seg(elbowX,H/2-a,W-pad,H/2-b);
    }
  }else{
    var sgn=vert
      ?(s.dir==='right'?1:s.dir==='left'?-1:0)
      :(s.dir==='up'?-1:s.dir==='down'?1:0);
    if(vert)d=seg(W/2,pad,W/2+sgn*lean,H-pad);
    else d=seg(pad,H/2,W-pad,H/2+sgn*lean);
  }
  return `<svg viewBox='0 0 ${W} ${H}' class='outage-icon'>${d}</svg>`;
}
/* Пустое C означает «правая сторона как A» — это подстановка, а не расчёт.
   Раньше в поле стояло слово AUTO, и фактический размер правой стороны не был
   виден нигде: оператор должен был держать в голове, чему он равен. Показываем
   само число. Связь с A сохраняется — поменяли высоту, подсказка поехала за ней.
   Автоматически считается только D, у неё и поля длины нет. */
function shapeCEffective(){
  var r=fabParseDimStrict(sDraft.h);
  return r.ok&&r.v>0?dimIn16(r.v):'= A';
}
/* Размеры в шапке нужны только тем типам, у которых НЕТ матрицы рёбер.
   У Smart-Shape матрица уже содержит A, B и C — шапка повторяла те же три числа
   вторым набором полей, и одно и то же приходилось вводить дважды. Круг,
   прямоугольник и остальные пресеты матрицы не имеют, им шапка остаётся. */
function shapeMasterSizeFields(){
  if(sDraft.type==='smart')return '';
  if(sDraft.type==='parallelogram')return shapeParaMasterSizeFields();
  if(sDraft.type==='triangle')return shapeTriMasterSizeFields();
  if(sDraft.type==='polygon')return shapePolyMasterSizeFields();
  if(sDraft.type==='custom')return shapeCustomMasterSizeFields();
  function field(id,key,label){
    return `<div><label>${label}</label>`
      +`<input id='${id}' value='${esc(sDraft[key])}' ${onAct('input',setShapeField,key,EL_VALUE)}></div>`;
  }
  if(sDraft.type==='circle')return field('shapeWField','w','Diameter');
  return field('shapeWField','w','B · Width')
    +field('shapeHField','h',sDraft.type==='raked'?'Long Height':'A · Height');
}
function shapeEdgeMatrix(){
  var m=sDraft.smart,cols=['A','B','C','D'],r=shapeDraftResult(),base=(r.valid&&r.base)||null;
  var head=cols.map(function(e){return `<span class='em-col' style='color:${shapeEdgeInk(e)}'>${e}</span>`;}).join('');
  function cell(e,html){return `<span class='em-cell'>${html}</span>`;}
  function lengthCell(e){
    if(e==='A')return cell(e,`<input id='emAlen' data-vfield='len' value='${esc(sDraft.h)}' ${onAct('input',setShapeField,'h',EL_VALUE)}>`);
    if(e==='B')return cell(e,`<input id='emBlen' data-vfield='len' value='${esc(sDraft.w)}' ${onAct('input',setShapeField,'w',EL_VALUE)}>`);
    if(e==='C')return cell(e,`<input id='emClen' data-vfield='num' data-live-placeholder value='${esc(m.C.len||'')}'`
      +` placeholder='${esc(shapeCEffective())}' ${onAct('input',setShapeC,EL_VALUE)}>`);
    return cell(e,`<input class='ro' id='emDlen' readonly value='${base?esc(dimIn16(base.Dlen)):'AUTO'}'>`);
  }
  /* Форма стороны: значок и список; выбранное — value. change — готовое действие onAct. */
  function formCell(e,change,opts,value){
    var options=opts.map(function(x){
      return `<option value='${x[0]}' ${value===x[0]?'selected':''}>${x[1]}</option>`;
    }).join('');
    return cell(e,`<div class='outage-pick'><span class='oi' id='oi_${e}'>${shapeOutageIcon(e)}</span>`
      +`<select ${change}>${options}</select></div>`);
  }
  function outCell(e){
    if(e==='D')return cell(e,`<input class='ro' id='emDout' readonly value='${base?esc(dimIn16(base.Dout)):'0'}'>`);
    return cell(e,`<input data-vfield='num' value='${esc(m[e].out||'0')}'`
      +` ${onAct('input',setShapeSimple,String(e),'out',EL_VALUE)} ${onAct('blur',shapeZeroIfEmpty,EL)}>`);
  }
  function outDirCell(e){
    if(e==='D')return cell(e,`<div class='outage-pick ro'>${shapeOutageIcon(e)}</div>`);
    var opts=shapeEdgeIsVert(e)
      ?[['','—'],['left','← Left'],['right','→ Right']]
      :[['','—'],['up','↑ Up'],['down','↓ Down']];
    return formCell(e,onAct('change',setShapeSimple,String(e),'dir',EL_VALUE),opts,m[e].dir||'');
  }
  /* У D вводятся только положение излома и уход ПЕРВОГО отрезка. Уход второго
     выводится из замыкания контура — концы стороны заданы верхом A и верхом C,
     поэтому ячейка «Outage past elbow» у неё остаётся показывающей. */
  function elbowCell(e,key){
    if(e==='D'&&key==='past')return cell(e,`<input id='emDpast' class='ro' readonly value='${base?esc(dimIn16(base.DpastOut)):'—'}'>`);
    return cell(e,`<input data-vfield='num' value='${esc(m[e].elbow[key]||'0')}'`
      +` ${onAct('input',setShapeElbow,String(e),key,EL_VALUE)} ${onAct('blur',shapeZeroIfEmpty,EL)}>`);
  }
  /* Для D значим только знак первого отрезка: второй досчитывается. Поэтому
     вместо четырёх режимов даём два и называем их по смыслу — вверх/вниз
     от уровня, как спрашивают на замере. */
  function elbowFormCell(e){
    var opts;
    if(e==='D')opts=[['','—'],['m1','↑ Up'],['m3','↓ Down']];
    else opts=[['','—']].concat(SS_MODES.map(function(x){
      return [x.id,x.id.toUpperCase()+' · '+(x.s1>0?'+':'−')+'/'+(x.s2>0?'+':'−')];
    }));
    return formCell(e,onAct('change',setShapeElbow,String(e),'mode',EL_VALUE),opts,m[e].elbow.mode||'');
  }
  function row(key,cellOf){return {k:key,cells:cols.map(cellOf).join('')};}
  var rows=[row('Length',lengthCell)];
  if(!m.elbowsOn){
    rows.push(row('Out of plumb / level',outCell));
    rows.push(row('Define Outage',outDirCell));
  }else{
    rows.push(row('Outage to elbow',function(e){return elbowCell(e,'to');}));
    rows.push(row('Elbow length',function(e){return elbowCell(e,'elbowLen');}));
    rows.push(row('Outage past elbow',function(e){return elbowCell(e,'past');}));
    rows.push(row('Elbow form',elbowFormCell));
  }
  var body=rows.map(function(x){
    return `<div class='em-row'><span class='em-key'>${esc(x.k)}</span>${x.cells}</div>`;
  }).join('');
  var elbowsButton=`<button class='${m.elbowsOn?'on':''}' ${onAct('click',setShapeElbows,!m.elbowsOn)}>`
    +`${m.elbowsOn?'Hide Elbows':'Show Elbows'}</button>`;
  var note=m.elbowsOn
    ?'compound edge break · on D the length and the outage past the elbow are calculated automatically'
    :'simple edge slope · D is calculated automatically';
  return `<div class='edge-matrix'>
    <div class='em-row em-head'><span class='em-key'>Edge</span>${head}</div>
    ${body}
    <div class='em-row em-foot'><span class='em-key'>${elbowsButton}</span><span class='em-note'>${note}</span></div>
  </div>`;
}
/* Визуальная область: угловые блоки иконками вокруг превью фигуры. */
function shapeCornerTile(c){
  var t=sDraft.smart.corners[c],on=t!=='none';
  var g={tl:'M6 26 L6 6 L26 6',tr:'M6 6 L26 6 L26 26',bl:'M6 6 L6 26 L26 26',br:'M26 6 L26 26 L6 26'}[c];
  var options=SS_CORNERS.map(function(x){
    return `<option value='${x[0]}' ${t===x[0]?'selected':''}>${x[1]}</option>`;
  }).join('');
  return `<div class='corner-tile ${on?'on':''}'><svg viewBox='0 0 32 32'><path d='${g}' fill='none' stroke='currentColor' stroke-width='2.4'/></svg>
    <select ${onAct('change',setShapeCorner,String(c),EL_VALUE)}>${options}</select></div>`;
}
function shapeMiniPreview(){
  var r=shapeDraftResult();
  if(!r.valid)return `<div class='mini-shape bad'>invalid</div>`;
  var b=fabEdgeBounds(r.points),W=Math.max(.001,b.maxX-b.minX),H=Math.max(.001,b.maxY-b.minY);
  var vw=150,vh=150,pad=12,sc=Math.min((vw-2*pad)/W,(vh-2*pad)/H);
  var dw=W*sc,dh=H*sc,x0=(vw-dw)/2,y0=(vh-dh)/2;
  function X(x){return x0+(x-b.minX)*sc;}
  function Y(y){return y0+dh-(y-b.minY)*sc;}
  var lines=(r.geometry.edges||[]).map(function(e){
    return '<line x1="'+X(e.p1[0])+'" y1="'+Y(e.p1[1])+'" x2="'+X(e.p2[0])+'" y2="'+Y(e.p2[1])+'"'
      +' style="stroke:'+shapeEdgeInk(e.id)+'" stroke-width="1.8"/>';
  }).join('');
  return `<svg class='mini-shape' viewBox='0 0 ${vw} ${vh}'>${lines}</svg>`;
}
function shapeSmartVisual(){
  var tile=function(c){return `<div class='cv ${c}'>${shapeCornerTile(c)}</div>`;};
  return `<div class='smart-visual'>
    ${tile('tl')}<div class='cv top' id='shapeMiniPreview'>${shapeMiniPreview()}</div>${tile('tr')}
    ${tile('bl')}<div class='cv bot'></div>${tile('br')}
  </div>`;
}
/* Матрица рёбер нотча: строка = ребро, колонки = длина / скос / направление.
   Одна раскладка на все углы — так видно, какое ребро куда уходит, без
   переключения между четырьмя разными карточками. */
function shapeNotchMatrix(map){
  var byCorner={};
  map.forEach(function(e){(byCorner[e.corner]=byCorner[e.corner]||[]).push(e);});
  function notchRow(e){
    var x=sDraft.smart.extraEdges[e.id]||{},vert=e.axis==='v';
    var dirs=vert?[['left','← left'],['right','→ right']]:[['up','↑ up'],['down','↓ down']];
    var skewed=ssNN(x.out)>0&&x.dir;
    var options=dirs.map(function(d){
      return `<option value='${d[0]}' ${x.dir===d[0]?'selected':''}>${d[1]}</option>`;
    }).join('');
    var skewActions=onAct('input',setShapeExtraOut,String(e.id),'out',EL_VALUE)+' '+onAct('blur',shapeZeroIfEmpty,EL);
    return `<div class='notch-row${skewed?' skewed':''}'>
          <span class='notch-id'>${e.id}<small>${vert?'vertical':'horizontal'}</small></span>
          <input data-vfield='len' value='${esc(x.len||'')}' placeholder='0' ${onAct('input',setShapeExtra,String(e.id),EL_VALUE)}>
          <input data-vfield='num' value='${esc(x.out||'0')}' placeholder='0' ${skewActions} data-i18n-title='${vert?'out of plumb':'out of level'}'>
          <select ${onAct('change',setShapeExtraOut,String(e.id),'dir',EL_VALUE)}><option value=''>—</option>${options}</select>
        </div>`;
  }
  return SS_ORDER.filter(function(c){return byCorner[c];}).map(function(c){
    return `<div class='notch-block'><div class='notch-head'><b>${c.toUpperCase()}</b><span>${byCorner[c].length} edges</span></div>
      <div class='notch-row notch-head-row'><span>Edge</span><span>Length</span><span>Skew</span><span>Direction</span></div>
      ${byCorner[c].map(notchRow).join('')}</div>`;
  }).join('');
}
/* Оба угловых блока — размеры рёбер нотча и координаты углов — принадлежат
   одному состоянию: угловой блок выбран или нет. Пока ни один угол не выбран,
   оба скрыты целиком, без заглушек. Если значения уже введены, блоки остаются
   видимыми, чтобы данные нельзя было потерять из виду. */
function shapeCornerSectionsVisible(){
  var m=sDraft.smart;
  return SS_ORDER.some(function(c){return m.corners[c]!=='none';});
}
/* Пустое поле там, где ноль осмысленный (уклон, вынос, координата угла),
   само становится нулём при уходе из поля: иначе фигура «ломается» на пустом
   месте и приходится искать, где именно не хватает нуля. */
function shapeZeroIfEmpty(el){
  if(String(el.value).trim()!=='')return;
  el.value='0';
  el.dispatchEvent(new Event('input',{bubbles:true}));
}
/* Подсветка проблемных полей. Работает без ререндера левой колонки, поэтому
   не сбивает фокус: пересчитываем только классы по текущим значениям. */
function shapeMarkFields(){
  document.querySelectorAll('#shapeEditorRoot [data-vfield]').forEach(function(el){
    var kind=el.getAttribute('data-vfield'),v=String(el.value==null?'':el.value).trim(),bad;
    if(kind==='len')bad=!(inch(v)>0);
    else if(kind==='angle')bad=!(v!==''&&isFinite(+v)&&+v>=0&&+v<90);
    else bad=(v!==''&&!fabParseDimStrict(v).ok);
    el.classList.toggle('bad',!!bad);
  });
}
