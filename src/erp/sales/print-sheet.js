/* =====================================================================
   sales/print-sheet  ·  печатный лист чертежа
   IN : фигура + её результат + строка заказа (может не быть)
   OUT: разметка листа для printSheetPrepare

   Раскладка задана владельцем: сверху слева тип стекла и размеры, справа
   заказчик / заказ / PO, посередине большой чертёж, снизу путь стекла по
   станциям мелким шрифтом — он же служит сверкой с чертежом, отдельной легенды
   на листе нет. Лишних рамок нет: только две разделительные линии.
   Нет значения — остаётся пустота, а не прочерк.
   ===================================================================== */

function salesSheetLineOf(shape){
  var order=salesSheetOrder();if(!order)return null;
  var id=(typeof salesBridge!=='undefined'&&salesBridge&&salesBridge.kind==='shape')?salesBridge.lineId:null;
  var lines=order.lines||[];
  var line=id?lines.find(function(l){return l.id===id;}):null;
  if(!line&&shape&&shape.ownerLineId)line=lines.find(function(l){return l.id===shape.ownerLineId;});
  /* Лист Recut — по чертежу Recut (erp/quality/recut). */
  var rc=salesSheetRecut();
  return line&&rc&&rc.lineId===line.id?recutLine(rc,line):line||null;
}
function salesSheetRecut(){
  var id=typeof salesBridge!=='undefined'&&salesBridge&&salesBridge.kind==='shape'?salesBridge.recutId:'';
  return id&&typeof recutFind==='function'?recutFind(id):null;
}
function salesSheetLineNumber(line){
  var order=salesSheetOrder();if(!line||!order)return '';
  var i=(order.lines||[]).findIndex(function(l){return l.id===line.id;}),rc=salesSheetRecut();
  return i<0?'':String(i+1)+(rc?' · RECUT '+rc.no:'');
}
/* Заголовок листа: у одинарного стекла это само стекло, у пакета — его состав.
   Разбивка L1 / C1 / L2 показывает, что за чем стоит. */
function salesSheetTitleLines(makeup,line){
  if(makeup&&(makeup.panes||[]).length>1){
    var mm=salesMakeupThicknessMm(makeup,salesSheetOrder()),kind=makeup.unitType==='triple'?'Triple':'Double';
    return {name:'Makeup '+String(makeup.code||''),spec:kind+(mm?' '+(Math.round(mm*10)/10)+' mm':'')};
  }
  var pane=makeup&&(makeup.panes||[])[0];
  if(pane&&pane.category==='laminated'&&typeof salesPaneProductSummary==='function')
    return {name:'Laminated',spec:salesPaneProductSummary(pane,0)};
  if(pane)return {name:salesGlassNameForPane(pane),spec:''};
  return {name:(line&&line.mark)||'Production Shape',spec:''};
}
/* «10 mm Clear», а не «Clear 10mm»: толщина читается первой. Если она уже
   вписана в название продукта, оттуда её и убираем, чтобы не повторялась. */
function salesSheetThicknessFirst(name,mm){
  var out=String(name||'');
  if(isFinite(mm)&&mm>0){
    out=out.replace(new RegExp('\\s*\\b'+mm+'\\s*mm\\b','i'),'').replace(/\s{2,}/g,' ').trim();
    return (mm+' mm'+(out?' '+out:'')).trim();
  }
  return out;
}
function salesGlassNameForPane(pane){
  if(!pane)return '';
  if(pane.category==='laminated')return 'Laminated';
  var g=glassProductById(pane.glassProductId),name=g?(g.name||g.code):'',ht=salesRouteHeatOf(pane);
  return salesSheetThicknessFirst(name,salesPaneGlassThicknessMm(pane))+(ht&&ht!=='AN'?' · '+ht:'')+(pane.heatSoak&&ht==='FT'?' + HST':'');
}
/* Состав пакета — ГОРИЗОНТАЛЬНОЕ сечение, как его рисует стекольщик: слои лежат
   стопкой сверху вниз от наружной стороны к внутренней, подпись стоит слева от
   своего слоя. Полость показана распорками по краям, покрытие — жирной линией
   на той грани, где оно на самом деле лежит.
   Разметка не SVG: на бумаге это несколько прямоугольников и текст, а текст
   в HTML набирается тем же шрифтом, что и весь лист. */
/* В самом чертеже места мало, поэтому используем складской код, а не длинное
   маркетинговое имя. Термообработка остаётся отдельной явной пометкой: её
   нельзя угадывать из похожего кода продукта. */
/* Внутри и на чертежах — Short name, пусто — код (владелец, 29.10.2026). */
function salesSheetGlassCode(glass){
  return String(glass&&(glassShortName(glass)||glass.name)||'').trim();
}
function salesSheetPlyText(ply){
  if(!ply)return '';
  var g=glassProductById(ply.glassProductId),ht=String(ply.heatTreatmentId||'').replace(/^HT-/,'').toUpperCase();
  return salesSheetGlassCode(g)+(ht&&ht!=='AN'?' '+ht:'')+(ply.heatSoak&&ht==='FT'?' + HST':'');
}
/* Плёнка межслойная: общая толщина прослойки и что это. Число слоёв на
   чертеже не пишем: «4 × 1.52 mm» читалось как четыре раза по 1.52, а 1.52 —
   уже вся прослойка (владелец, 26.11.2026: «оставить только мм»). */
function salesSheetFilmText(film){
  if(!film)return '';
  var pr=(typeof mdById==='function')?mdById('interlayerProduct',film.productId):null;
  var mm=+film.thicknessMm;
  return (isFinite(mm)&&mm>0?mm+' mm ':'')+((pr&&(pr.code||pr.name))||'');
}
/* Короткая подпись поверхности для верхней схемы. Полный рецепт остаётся в
   маршруте ниже листа; здесь нужны код материала и однозначная грань. */
function salesSheetTreatmentCode(treatments){
  return (treatments||[]).map(function(t){
    if(t.kind==='coating')return t.where;
    var table=t.kind==='frit'?'fritProduct':'spandrelProduct';
    var product=(typeof mdById==='function')?mdById(table,t.spec&&t.spec.productId):null;
    /* Код уже начинается с вида (FRIT-CER) — вид второй раз не пишем
       (владелец 27.11.2026: «фрит 2 раза»). */
    var kind=t.kind==='frit'?'FRIT':'SPDL',code=product&&(product.code||product.name);
    if(code&&String(code).toUpperCase().indexOf(kind)===0)kind='';
    return [kind,code,t.spec&&t.spec.color,t.where].filter(Boolean).join(' ');
  }).join(' ');
}
function salesSheetTreatmentFaces(treatments){
  return ['out','in'].filter(function(face){
    return (treatments||[]).some(function(t){return t.face===face;});
  }).map(function(face){return ' coat-'+face;}).join('');
}
/* Слоёный ли юнит: пакет, ламинат или спандрел. От этого зависит вся верхняя
   раскладка листа. */
function salesSheetIsLayered(makeup,sand){
  var panes=(makeup&&makeup.panes)||[];
  if(panes.length>1||sand&&sand.length)return true;
  return panes.some(function(p,i){return p&&(p.category==='laminated'||salesPaneIsMirror(p)||salesRouteSurfaceTreatments(p,i).length>0);});
}
/* Зеркало — стекло, у которого Mirror в имени или коде карточки. */
function salesPaneIsMirror(pane){
  var g=pane&&pane.category!=='laminated'?glassProductById(pane.glassProductId):null;return !!g&&/mirror/i.test([g.name,g.shortName,g.code].join(' '));
}
/* Зеркало в схеме — разрезом (владелец, 22.12.2026): толстая линия сверху — отражающая сторона, под стеклом слой подложки, ниже
   стороны герметика. mine — работы этого стекла. */
function salesSheetMirrorRows(mine,surf){
  var seal=mine.filter(function(x){return x.type==='mirrorsealant';})[0],row=function(text,layer,face){return '<div class="mk-row"><span>'+esc(text)+'</span>'+layer+'<em class="mk-face-name">'+face+'</em></div>';};
  return (mine.some(function(x){return x.type==='mirrorbacker';})?row('Safety backer','<i class="mk-film"></i>','#'+surf[1]+' BACK SIDE'):'')+
    (seal?row('Edge sealant: '+seal.edges,'<i></i>',''):'');
}
function salesSheetPaneText(pane,index){
  if(!pane)return '';
  var g=glassProductById(pane.glassProductId);
  var bits=[salesSheetGlassCode(g)],what=salesSheetTreatmentCode(salesRouteSurfaceTreatments(pane,index));
  if(what)bits.push(what);
  var ht=salesRouteHeatOf(pane);
  if(ht&&ht!=='AN')bits.push(ht+(pane.heatSoak&&ht==='FT'?' + HST':''));
  return bits.filter(Boolean).join(' ');
}
function salesSheetSpacerCode(sp){
  return spacerSystemCode(sp);
}
function salesSheetCavityText(makeup,i){
  var c=(makeup.cavities||[])[i-1];
  var sp=mdById('spacerVariant',c&&c.spacerVariantId),gas=mdById('gasProduct',c&&c.gasProductId);
  var spacer=sp?[sp.size,salesSheetSpacerCode(sp)].filter(Boolean).join(' '):'';
  return spacer+(gas&&gas.code&&gas.code!=='AIR'?('+'+gas.code):'')||('Cavity '+i);
}
/* Раскладка принадлежит форме строки, поэтому Makeup сам по себе о ней не
   знает. Схема сечения получает текущую форму, включая ещё не сохранённый
   черновик. Размеры профиля берём из каталога, стороны — с учётом разворота. */
function salesSheetMuntinInfo(shape){
  var m=shape&&shape.muntin;
  if(!m||!m.enabled||!(m.verticalBars||m.horizontalBars))return null;
  var p=muntinProductOf(m),flip=!!m.flipped;
  var outside=flip?p.interiorColor:p.exteriorColor,inside=flip?p.exteriorColor:p.interiorColor;
  /* Чёрный и белый на производственном листе печатаются чистыми цветами.
     Для других цветов принимаем только hex, а не произвольный CSS из JSON. */
  function ink(name,hex){
    if(/^white$/i.test(name))return '#ffffff';
    if(/^black$/i.test(name))return '#000000';
    return /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(hex||'')?hex:'#000000';
  }
  var ext=ink(outside,flip?p.interiorHex:p.exteriorHex);
  var int=ink(inside,flip?p.exteriorHex:p.interiorHex);
  var text='Muntin bar: '+p.label;
  var size=dimIn(p.faceWidthIn)+' × '+dimIn(p.depthIn);
  /* Каталожная подпись может быть именем профиля без размеров. */
  if(p.label.indexOf(dimIn(p.faceWidthIn))<0||p.label.indexOf(dimIn(p.depthIn))<0)text+=' · '+size;
  /* Цвет на чертеже — всегда словом (владелец, 14.12.2026: «на чертеже цвет обязательно»), и когда в имени профиля его нет. */
  if(outside!==inside)text+=' · '+outside+' ext / '+inside+' int';
  else if(p.label.toLowerCase().indexOf(outside.toLowerCase())<0)text+=' · '+outside;
  /* Профиль удалён из Data: его размер и цвет неизвестны — чужие не печатаем. */
  if(p.removed)text='Muntin bar: '+p.label;
  var width=Math.max(12,Math.min(60,8*p.faceWidthIn/Math.max(p.depthIn,0.01)));
  var svg='<svg class="mk-muntin" style="width:'+width+'px;height:8px" width="'+width+'" height="8" viewBox="0 0 '+width+' 8" aria-hidden="true">'+
    '<rect width="'+width+'" height="8" fill="'+ext+'"/>'+
    (ext!==int?'<rect y="4" width="'+width+'" height="4" fill="'+int+'"/>':'')+
    '<rect x="0.5" y="0.5" width="'+(width-1)+'" height="7" fill="none" stroke="#000000" stroke-width="1"/>'+
    '</svg>';
  return {text:text,svg:svg};
}
/* Work order и станция: «Muntin · 5/8″ Black», двухцветный — снаружи / внутри. */
function salesMuntinRouteText(shape){
  var m=shape&&shape.muntin;if(!m||!m.enabled||!(m.verticalBars||m.horizontalBars))return '';
  var p=muntinProductOf(m);if(p.removed)return 'Muntin · see drawing';
  var out=m.flipped?p.interiorColor:p.exteriorColor,ins=m.flipped?p.exteriorColor:p.interiorColor;
  return 'Muntin · '+dimIn(p.faceWidthIn)+' '+out+(ins!==out?' / '+ins:'');
}
/* Верхняя грань подписана сверху, нижняя снизу — на своей высоте. Обе в одну
   строку читались как «1 2» без понимания, где какая. */
function salesSheetFaceNums(top,bottom){
  return '<em class="mk-faces"><i>'+(top?'#'+top:'')+'</i><i>'+(bottom?'#'+bottom:'')+'</i></em>';
}
/* step — ступенчатый юнит (sales/step-unit): у лайта размер и «smaller /
   larger», полоска меньшего короче; current — лист одного стекла. */
/* sand — работы на поверхностях строки (sales/mark-surface): «SAND #2», «BACKER #2», «SEALANT» у стекла и штриховка на этой стороне,
   как у фрита (владелец, 22.12.2026). */
function salesSheetMakeupHTML(makeup,shape,step,names,current,sand){
  var panes=(makeup&&makeup.panes)||[];
  var stepped=!!(step&&step.step),small=function(i){var l=stepped&&step.lites[i];return l&&l.area<step.lites[step.big].area-1e-6?' mk-smaller':'';};
  var sizeOf=function(i){return stepped?'<small class="mk-size">'+esc(salesStepLiteText(step,i,names))+'</small>':'';};
  var cur=function(i){return current===i?' mk-current':'';};
  /* Схема нужна там, где слоёв больше одного: пакет, ламинат, спандрел с его
     поверхностью. У простого одинарного стекла всё сказано в заголовке слева. */
  if(!salesSheetIsLayered(makeup,sand))return '';
  var sandOf=function(p,i,side,sandOnly){var own=salesGlassSurfaces(p,i,side),mine=(sand||[]).filter(function(x){return own.indexOf(x.n)>=0&&(!sandOnly||x.type==='sandblast');}),surf=salesPaneSurfaces(i);
    return {text:salesSurfaceMarkText(mine),faces:mine.filter(function(x){return x.type!=='mirrorsealant';}).map(function(x){return {face:x.n===surf[0]?'out':'in'};})};};
  var rows='',muntin=salesSheetMuntinInfo(shape),m=shape&&shape.muntin;
  /* Строки схемы по счёту: первая и последняя строка каждого лайта — по ним
     шов ступеньки знает, через сколько строк тянуться. */
  var rn=0,top=[],bot=[],row=function(html){rows+=html;return rn++;};
  /* Double имеет единственную камеру. У Triple отсутствие выбора нельзя
     выдавать за наружную камеру или дублировать раскладку в обеих. */
  var cavityIndex=panes.length===2?0:(m&&(m.cavityIndex===0||m.cavityIndex===1)?m.cavityIndex:null);
  panes.forEach(function(p,i){
    if(i){
      var bar=i-1===cavityIndex?muntin:null,stepCav=!!small(i-1)!==!!small(i);
      /* Герметик камеры — у каждой камеры, на листе юнита и листах стёкол
         (пункт 1 плана v1.16, вариант 2 владельца, 30.10.2026): «Sealant:
         Silicone» под камерой. У ступенчатого юнита строка фиксированной
         высоты: раскладка, герметик и шов — одной подписью. */
      var seal=salesSheetSealantText(makeup,i),stepText=stepCav?['Step',SALES_STEP_SEALS[step.seal]].join(' · '):'';
      row('<div class="mk-row"><span>Cavity'+(panes.length>2?' '+i:'')+': '+esc(salesSheetCavityText(makeup,i))+
        (stepped?(bar||seal||stepText?'<small class="mk-size">'+esc([bar&&bar.text,seal,stepText].filter(Boolean).join(' · '))+'</small>':''):(bar?'<small class="mk-muntin-text">'+esc(bar.text)+'</small>':'')+(seal?'<small class="mk-size mk-seal">'+esc(seal)+'</small>':''))+'</span>'+
        /* Распорка стоит по меньшему из двух стёкол камеры (владелец,
           20.10.2026) — полоска камеры той же длины, что у меньшего. */
        '<i class="mk-cav'+(small(i-1)||small(i)?' mk-smaller':'')+'">'+(bar?bar.svg:'')+'</i><em></em></div>');
    }
    var surf=salesPaneSurfaces(i),own=(sand||[]).filter(function(x){return surf.indexOf(x.n)>=0;}),works=own.filter(function(x){return x.type!=='sandblast';}),mirror=p.category!=='laminated'&&(works.length>0||salesPaneIsMirror(p));
    var sb=sandOf(p,i,'',mirror),face=salesSheetTreatmentFaces(salesRouteSurfaceTreatments(p,i).concat(sb.faces));
    /* Ламинат — не один слой: внутри свои стёкла и плёнки между ними, и по
       хендофу 9м это ДВА отдельных стекла со своими L-номерами. Показываем их
       раздельно, иначе цех не увидит, что именно склеивают. */
    if(p.category==='laminated'){
      /* Склейка 2–4 стёкол: стекло, его плёнки, следующее… Номера граней пакета —
         только у наружного и внутреннего, среднее закрыто плёнками. */
      var lam=p.laminated||{},sides=salesLamSides(p),gaps=salesLamGaps(p);
      sides.forEach(function(side,k){
        var tr=salesRouteSurfaceTreatments(p,i,side),ps=sandOf(p,i,side),first=k===0,last=k===sides.length-1;
        var html='<div class="mk-row'+cur(i)+'"><span>Lite '+(i+1)+salesLamLetter(p,side)+': '+esc([salesSheetPlyText(lam[side]),salesSheetTreatmentCode(tr),ps.text].filter(Boolean).join(' '))+(first?sizeOf(i):'')+'</span>'+
          '<i class="mk-pane'+salesSheetTreatmentFaces(tr.concat(ps.faces))+small(i)+'">'+(first?'<!--seal-top-'+i+'-->':'')+(last?'<!--seal-bottom-'+i+'-->':'')+'</i>'+(first?salesSheetFaceNums(surf[0],''):last?salesSheetFaceNums('',surf[1]):salesSheetFaceNums('',''))+'</div>';
        var n=row(html);if(first)top[i]=n;if(last)bot[i]=n;
        (gaps[k]||[]).forEach(function(f){
          row('<div class="mk-row"><span>film: '+esc(salesSheetFilmText(f))+'</span>'+
            '<i class="mk-film'+small(i)+'"></i><em></em></div>');
        });
      });
      return;
    }
    top[i]=bot[i]=row('<div class="mk-row'+cur(i)+'"><span>Lite '+(i+1)+': '+esc([salesSheetPaneText(p,i),sb.text].filter(Boolean).join(' '))+sizeOf(i)+'</span>'+
      '<i class="mk-pane'+face+small(i)+(mirror?' mk-mirror':'')+'"><!--seal-top-'+i+'--><!--seal-bottom-'+i+'--></i>'+(mirror?'<em class="mk-face-name">#'+surf[0]+' REFLECTIVE SIDE</em>':salesSheetFaceNums(surf[0],surf[1]))+'</div>');
    if(mirror)salesSheetMirrorRows(works,surf).split(/(?=<div class="mk-row">)/).filter(Boolean).forEach(row);
  });
  /* Шов ступеньки — на грани большего стекла, обращённой к меньшим, и тянется
     до наружной грани самого дальнего меньшего стекла подряд. */
  rows=rows.replace(/<!--seal-(top|bottom)-(\d+)-->/g,function(x,side,k){
    var i=+k,d=side==='top'?-1:1,j=i;
    if(!stepped||small(i))return '';
    while(j+d>=0&&j+d<panes.length&&small(j+d))j+=d;
    return j===i?'':salesSheetStepSeal(step.seal,side,(side==='top'?top[i]-top[j]:bot[j]-bot[i])*SALES_SHEET_STEP_ROW+1);
  });
  if(muntin&&panes.length>2&&cavityIndex==null)
    rows+='<div class="mk-muntin-unassigned">'+esc(muntin.text)+' · Cavity not selected</div>';
  return '<div class="sheet-mk-rows'+(stepped?' mk-stepped':'')+'">'+rows+'</div>';
}
/* Шаг строки схемы ступенчатого юнита: высота 26px + зазор 4px
   (.mk-stepped в modules.css). По нему шов знает свою высоту в пикселях. */
var SALES_SHEET_STEP_ROW=30;
/* Шов по ступеньке в схеме — по примерам владельца (PDF «TYPE SEAL»; «зачем
   дублируешь, если можно сделать в лайтах»). Лежит на выступе большего
   стекла, side — его грань к меньшим ('top' / 'bottom'), h — до наружной
   грани дальнего меньшего стекла:
   Flat — герметик заподлицо с меньшими стёклами, на выступе пусто;
   Edge to edge — клин от края большего стекла до наружного края меньшего;
   Flat + buttered fill — тонкий слой по торцам меньших стёкол и по выступу. */
function salesSheetStepSeal(seal,side,h){
  return seal==='edge'||seal==='buttered'?'<b class="mk-step-seal '+seal+' '+side+'" style="height:'+h+'px"></b>':'';
}
/* Герметик камеры — им же заливают ступеньку («доп. силикон по ступеньке»).
   Имя из каталога: Polysulphide, Silicone, новый — его имя. Ссылка битая —
   «not found», а не другой герметик. */
function salesSheetSealantName(makeup,i){
  var c=(makeup.cavities||[])[i-1],s=c&&typeof mdById==='function'?mdById('sealantProduct',c.secondarySealantId):null;
  return s&&s.name?String(s.name):'';
}
function salesSheetSealantText(makeup,i){
  var c=(makeup.cavities||[])[i-1];if(!c)return '';
  var name=salesSheetSealantName(makeup,i);
  return name?'Sealant: '+name:'Sealant not found';
}
function salesSheetRouteHTML(route){
  if(!route||!route.lites.length)return '';
  /* Цепочкой, а не таблицей: колонки под две станции растягивались на всю
     ширину и оставляли пустоту. Здесь строка ровно такой длины, какой нужно. */
  var body=route.lites.map(function(l){
    var chain=l.stations.map(function(s){
      return '<b>'+esc(s.code)+'</b> '+s.items.map(function(t){return esc(t);}).join(' · ');
    }).join('<i>&rsaquo;</i>');
    if((l.unassigned||[]).length)chain+=(chain?'<i>&rsaquo;</i>':'')+'<b>NO STATION</b> '+l.unassigned.map(function(t){return esc(t);}).join(' · ');
    /* Подписан и одинарный лайт: без подписи слева оставалась пустая колонка,
       и строка маршрута начиналась с провала. */
    var name=[l.label,l.glass].filter(Boolean).join(' · ');
    return '<div class="sheet-leg'+(name?'':' bare')+'">'+
      (name?'<span>'+esc(name)+'</span>':'')+
      '<em>'+chain+'</em></div>';
  }).join('');
  return '<div class="sheet-route"><div class="sheet-route-t">ROUTE</div>'+body+'</div>';
}
/* Собирает лист. svg — уже готовый чертёж без собственного заголовка. */
/* Вес на листе — тот же расчёт, что в заказе (salesLineWeight; владелец,
   30.10.2026, этап 7): нормы заказа, геометрия лайтов строки, всё, что
   входит в юнит, — у ламината оба стекла и плёнка, у пакета ещё рамка, газ
   и герметики. По этой цифре в цехе считают подъём. liteIndex — лист одного
   стекла: только его слои. Неполный — известное и Partial с тем, чего нет
   (вариант 1 владельца, пункт 14); посчитать нечего — null. */
function salesSheetWeight(line,order,liteIndex){
  if(!line||!order||typeof salesLineWeight!=='function')return null;
  var w=salesLineWeight(line,order),n=(order.lines||[]).findIndex(function(l){return l.id===line.id;})+1;
  var rows=liteIndex==null?w.rows:w.rows.filter(function(r){return r.lite===liteIndex;});
  var gaps=liteIndex==null||!w.rows.length?w.gaps:[];
  if(liteIndex!=null)rows.forEach(function(r){if(r.kg==null&&r.gap&&!gaps.some(function(g){return g.key===r.gap.key;}))gaps.push(r.gap);});
  var known=rows.reduce(function(s,r){return s+(r.kg||0);},0),complete=rows.length>0&&rows.every(function(r){return r.kg!=null;});
  if(!complete&&!(known>0))return null;
  return {kg:known,complete:complete,estimated:rows.some(function(r){return r.estimated&&r.kg!=null;}),
    missing:complete?'':salesWeightMissingText({complete:false,gaps:gaps.map(function(g){return Object.assign({},g,{lines:[n||1]});})})};
}
function salesSheetWeightText(w){
  if(!w)return '';
  var kg=(w.kg>=10?Math.round(w.kg):w.kg.toFixed(1))+' kg';
  /* Владелец 06.11.2026: цеху — примерный вес «≈», без Partial и без «чего
     нет» (лишнее путает); подробности — офису на экране заказа. */
  return (w.complete&&!w.estimated?'':'≈ ')+kg;
}
/* opts.liteIndex — лист одного стекла ступенчатого юнита: размер, площадь,
   вес и маршрут этого стекла, его строка в составе выделена. opts.step —
   готовая ступенька строки (иначе считается здесь по форме листа). */
function salesShapeSheetHTML(shape,result,svg,kind,opts){
  opts=opts||{};
  var line=salesSheetLineOf(shape);
  var order=salesSheetOrder();
  var makeup=(line&&order&&typeof salesMakeupById==='function')?salesMakeupById(order,line.makeupId):null;
  var ok=typeof shapeSheetOk==='function'?shapeSheetOk(result):!!(result&&result.valid);
  /* Форма своего лайта, открытая из строки, — это лист того стекла. */
  var ownLite=typeof salesBridge!=='undefined'&&salesBridge&&salesBridge.kind==='shape'&&salesBridge.liteIndex!=null?salesBridge.liteIndex:null;
  var liteIndex=opts.liteIndex!=null?opts.liteIndex:ownLite;
  /* shape — своя форма одного стекла, в редакторе ещё не сохранённая: остальные стёкла юнита живут на общей форме. Раньше
     она шла в маршрут как форма юнита, и Sandblast одного стекла вставал обоим (владелец, 22.12.2026). */
  if(ownLite!=null&&line&&!salesLiteDraft&&!(opts.step&&!opts.step.lites[ownLite].own)){
    salesLiteDraft={lineId:line.id,liteIndex:+ownLite,shape:shape};
    try{return salesShapeSheetHTML(shape,result,svg,kind,opts);}finally{salesLiteDraft=null;}
  }
  var step=opts.step||(line&&typeof salesShapeStepInfo==='function'?(liteIndex!=null?salesLineStepInfo(line,order):salesShapeStepInfo(shape,line,order)):null);
  /* Лист одного стекла — у ступенчатого юнита и у стекла со своей формой. */
  var stepLite=step&&liteIndex!=null&&step.lites[liteIndex]&&(step.step||step.lites[liteIndex].own||step.lites[liteIndex].mirror)?step.lites[liteIndex]:null;
  var names=result&&result.geometry&&typeof shapeEdgeNames==='function'?shapeEdgeNames(result.geometry):null;
  if(step&&step.step&&liteIndex!=null&&line&&typeof salesLineGeometryShape==='function'){var mainR=ShapeModule.compute(salesLineGeometryShape(line));if(mainR&&mainR.geometry)names=shapeEdgeNames(mainR.geometry);}
  /* Стекло размером с форму — площадь формы, за вычетом вырезов: лист Lite 2 писал 14.58 вместо 14.25. */
  var areaFt2=stepLite&&!(stepLite.asShape&&!stepLite.own&&ok)?stepLite.area/144:ok?result.area/144:0;
  var w=salesSheetWeight(line,order,stepLite?liteIndex:null),weight=salesSheetWeightText(w);

  /* Единицы листа — из настройки чертежа (Data → Forms → Drawing). */
  var over=shapeUnitsStyle(shape&&shape.drawingStyle);
  var finished=drawWithStyle(function(){var u=dimPrintText;return stepLite?u(stepLite.w)+' × '+u(stepLite.h):ok?u(result.width)+' × '+u(result.height):'';},over);
  var size=finished?'Finished '+finished:'';
  var mass=[areaFt2?areaFt2.toFixed(2)+' sq ft':'',weight?weight:''].filter(Boolean).join(' · ');
  var lineText=salesSheetLineNumber(line);
  var route=salesPrintRoute(line,order,stepLite&&line&&typeof salesLineGeometryShape==='function'?salesLineGeometryShape(line):shape,result);
  /* Лист одного стекла — его маршрут, без соседних лайтов. */
  if(stepLite&&route){var nm='Lite '+(liteIndex+1);route=Object.assign({},route,{lites:route.lites.filter(function(l){return String(l.label).replace(/[a-d]$/,'')===nm;})});}

  var sand=salesSurfaceMarks(line,stepLite?salesLineGeometryShape(line):shape,order),layered=salesSheetIsLayered(makeup,sand),t=salesSheetTitleLines(makeup,line);
  /* Одинарное стекло считают штуками, пакет и ламинат — юнитами: это разные
     вещи на складе и в отгрузке. */
  var rc=salesSheetRecut(),n=rc?rc.qty:line?Math.max(0,(line.qty||1)-unitCancelled(line)):0;
  var assembled=makeup&&((makeup.panes||[]).length>1||(makeup.panes||[]).some(function(p){return p.category==='laminated';}));
  var qty=line?(n+' '+(assembled?(n===1?'unit':'units'):(n===1?'pc':'pcs'))):'';
  /* Метка строки — это примечание цеху, поэтому она стоит в NOTE, а не рядом с
     номером: владелец «Note это и есть d2». Свободный текст строки идёт следом. */
  var note=[line&&line.mark,line&&line.notes].filter(Boolean).join(' · ');
  /* Шапка и низ — из шаблона формы Drawing (erp/documents/drawing-form);
     по умолчанию это прежние строки листа. Поля листа — его же числа. */
  var tpl=drawFormTpl(order),st=drawStyle(tpl,over),root=drawSheetRootAttrs(st,tpl),edit=drawFormPreview&&drawFormPreview.edit;
  var fields=drawSheetLastFields={customer:order?salesCustomerDisplay(order.customerId):'',customerPo:order&&order.customerPo||'',order:order&&order.businessNumber||'',
    date:finToday(),line:lineText,glass:t.name,spec:t.spec||'',qty:qty,finished:finished,mass:mass,note:note,tag:'',dueDate:order&&order.dueDate||''};
  /* Поля компании — общий набор бланков (formCompanyFields); у заказа из
     архива — реквизиты дня его ухода. */
  var frozen=drawFrozenOf(order),co=frozen&&frozen.company||null;
  formCompanyFields(co).forEach(function(f){fields[f.k]=f.v;});
  /* Цены — по запросу поля (функцией): лист без них их не считает. Цены —
     ячейки строки в Sales (salesMetricCell): Unit Price, Line Total,
     Materials; ручная цена строки — тоже оттуда. */
  var price=null,money=function(v){return v==null||!isFinite(v)?'':docMoney(v);};
  var priced=function(){if(!price&&line&&order)try{price=salesLineCommercialPrice(line,order);}catch(e){price={};}return price||{};};
  Object.assign(fields,{unitPrice:function(){return money(priced().unit);},linePrice:function(){return money(priced().line);},
    materialsPrice:function(){var p=priced();return p.missingMaterials||p.unsupportedCurrency?'':money(p.materials);}});
  (co?(co.myFields||[]).map(function(f){return {k:'my.'+f.id,v:function(){return f.value;}};}):formMyFields()).forEach(function(f){fields[f.k]=f.v();});
  var ctx={field:function(k){var v=fields[k];if(typeof v==='function')v=fields[k]=v();return v==null?'':v;}};
  return '<div class="print-shape-sheet'+root.cls+'"'+root.style+'>'+
    /* Три опоры, по которым лист опознают, — одной строкой поверх всего:
       заказчик слева, PO по центру, номер заказа справа. */
    drawHeadHTML(tpl,ctx,edit)+
    /* Чертёж слева во всю высоту, состав и числа — колонкой справа. */
    '<div class="sheet-body">'+
      '<div class="sheet-field">'+(stepLite&&stepLite.mirror?salesMirrorSheetSvg(svg):svg)+'</div>'+
      '<div class="sheet-side'+(layered?' layered':'')+'">'+
        '<div class="sheet-name">'+
          '<div class="sheet-title">'+esc(t.name)+'</div>'+
          (t.spec?'<div class="sheet-spec">'+esc(t.spec)+'</div>':'')+
          (qty?'<div class="sheet-qty">'+esc(qty)+'</div>':'')+
          (stepLite?'<div class="sheet-lite">Glass: Lite '+(liteIndex+1)+' of '+step.lites.length+'</div>'+(stepLite.mirror?'<div class="sheet-mirror">MIRRORED</div>':''):step?step.lites.filter(function(l){return l.mirror;}).map(function(l){return '<div class="sheet-lite">Lite '+(l.index+1)+' is MIRRORED · see its sheet</div>';}).join(''):'')+
        '</div>'+
        (layered?'<div class="sheet-mk">'+salesSheetMakeupHTML(makeup,shape,step,names,stepLite?liteIndex:null,sand)+'</div>':'')+
        '<div class="sheet-nums">'+
          (size?'<div class="sheet-size">'+esc(size)+'</div>':'')+
          (mass?'<div class="sheet-mass">'+esc(mass)+'</div>':'')+
          
          '<div class="sheet-who">'+
            '<span>LINE</span><b>'+esc(lineText)+'</b>'+
            '<span>NOTE</span><b class="sheet-note">'+esc(note)+'</b>'+
          '</div>'+
        '</div>'+
      '</div>'+
    '</div>'+
    salesSheetRouteHTML(route)+
    drawFootHTML(tpl,ctx,edit)+
  '</div>';
}
/* Подпись стекла слева в подвале (там пусто): печать чертежей из батча —
   «каждое стекло — стикер, к нему бумажка» (владелец, 4 октября 2026).
   Лист строки строится один раз, подпись дописывается на каждое стекло. */
/* Место подписи задаёт шаблон формы Drawing (блок Glass tag). */
function salesSheetFoot(html,text){
  return text?String(html).replace(/<span([^>]*)><!--sheet-tag--><\/span>/,function(m,a){return '<span class="sheet-tag"'+a+'>'+esc(text)+'</span>';}):html;
}
/* Лист чертежа строки без открытия редактора — окно Drawings и печать
   нескольких чертежей сразу. Владелец, 26.09.2026: после батча чертёж было не
   открыть и не распечатать. Редактор рисует лист из своего sDraft и
   salesBridge, поэтому на время отрисовки подставляем копию формы строки и
   всё возвращаем. Редактировать здесь нечего — строка в батче тоже рисуется. */
/* recut — лист Recut со своим чертежом: «Recut n · Line m». */
/* liteIndex — лист одного стекла ступенчатого юнита («у каждого стекла свой
   лист», владелец 20.10.2026): лайт со своей формой — её чертёж, лайт с
   отступом — его контур (shapeLiteSheetSvg), лайт размером с форму — чертёж
   формы без пунктира меньшего лайта. Обычный юнит получает лист строки. */
function salesLineDrawing(line,recut,liteIndex,order){order=salesOrderArg(order);return mdWithPins(order,function(){return salesLineDrawingOf(line,recut,liteIndex,order);});}
function salesLineDrawingOf(line,recut,liteIndex,order){
  var geo=recut&&typeof recutLine==='function'?recutLine(recut,line):line;
  var shape=geo&&salesShapeByRef(geo.shapeRef);if(!shape)return null;
  var keep={draft:sDraft,bridge:salesBridge,view:sView,lite:typeof sEdgeLite==='undefined'?null:sEdgeLite,place:sManufacturingPlace};
  try{
    sDraft=normalizeShapeDef(JSON.parse(JSON.stringify(shape)));salesBridge=Object.assign({kind:'shape',lineId:line.id,order:order},geo!==line?{recutId:recut.id}:{});
    sView='production';sEdgeLite=null;sManufacturingPlace=null;
    if(typeof salesApplyLineGlassThicknessToShape==='function')salesApplyLineGlassThicknessToShape(geo,sDraft,undefined,order);
    salesApplyMarkSurfaces(geo,sDraft,null,order);
    var r=ShapeModule.compute(sDraft);
    if(!shapeSheetOk(r))return {line:line,error:String((r.errors&&r.errors[0])||r.reason||'Invalid geometry')};
    var step=liteIndex!=null&&typeof salesShapeStepInfo==='function'?salesShapeStepInfo(sDraft,geo,order):null,sheet=salesStepLiteSheet(r,geo,liteIndex,step);
    if(sheet)return Object.assign({line:line,lite:liteIndex},sheet);
    return {line:line,html:salesShapeSheetHTML(sDraft,r,shapeSheetSvg(r,false),'PRODUCTION DRAWING')};
  }catch(e){return {line:line,error:String(e&&e.message||e)};}
  finally{sDraft=keep.draft;salesBridge=keep.bridge;sView=keep.view;sEdgeLite=keep.lite;sManufacturingPlace=keep.place;}
}
/* Лист одного стекла по текущей форме (sDraft, r) — общий для окна
   Drawings, станции и печати из редактора формы. Своя форма — её чертёж (и
   когда размер тот же: отверстия, вырезы и Sandblast у неё свои), лайт с
   отступом — его контур, размером с форму — чертёж формы без пунктира.
   Юнит без ступеньки и стекло на общей форме — null: лист строки. */
function salesStepLiteSheet(r,geo,liteIndex,step){
  var sl=step&&liteIndex!=null?step.lites[liteIndex]:null;if(!sl||!(step.step||sl.own||sl.mirror))return null;
  var opts={liteIndex:liteIndex,step:step};
  /* Sandblast соседнего стекла на лист этого стекла не ставим. */
  if(!sl.own&&r.featureGeometry){
    var faces=salesPaneSurfaces(+liteIndex),mine=(r.featureGeometry.sandblasts||[]).filter(function(s){var n=shapeMarkSurface(s.source);return !n||faces.indexOf(n)>=0;});
    r=Object.assign({},r,{featureGeometry:Object.assign({},r.featureGeometry,{sandblasts:mine})});
  }
  if(sl.asShape&&!sl.own)return {html:salesShapeSheetHTML(sDraft,r,shapeSheetSvg(r,false,{noStep:true}),'PRODUCTION DRAWING',opts)};
  /* Меньшее стекло прямоугольника — тоже прямоугольник: его лист рисуется
     тем же путём, что лист большего, а не контурным слоем (пункт 1 плана
     v1.16: на листах 4/7/15 появлялись «90.00°», заливка и другие размеры). */
  var rect=sl.own?null:salesStepLiteRect(sDraft,sl);
  if(sl.own||rect){
    var keep={draft:sDraft,bridge:salesBridge};
    try{
      sDraft=rect||normalizeShapeDef(JSON.parse(JSON.stringify(salesLineLiteShape(geo,liteIndex))));salesBridge=Object.assign({},salesBridge,{liteIndex:liteIndex});
      if(sl.own)salesApplyMarkSurfaces(geo,sDraft,liteIndex,salesSheetOrder());
      var ro=ShapeModule.compute(sDraft);
      if(!shapeSheetOk(ro))return {error:String((ro.errors&&ro.errors[0])||ro.reason||'Invalid geometry')};
      return {html:salesShapeSheetHTML(sDraft,ro,shapeSheetSvg(ro,false,rect?{noStep:true}:undefined),'PRODUCTION DRAWING',opts)};
    }finally{sDraft=keep.draft;salesBridge=keep.bridge;}
  }
  var lite={index:liteIndex,label:'Lite '+(liteIndex+1),points:sl.points,edgeIds:step.ids,units:typeof sMetricDetail!=='undefined'&&sMetricDetail?'mm':'in'};
  return {html:salesShapeSheetHTML(sDraft,r,shapeSheetSvg(r,false,{lite:lite}),'PRODUCTION DRAWING',opts)};
}
/* Чертёж зеркального стекла — как оно лежит на столе: рисунок отражён слева направо, надписи читаются. Отражается готовый лист, поэтому у
   любой фигуры — Custom, DXF, 2D sketch, вырезы, отверстия — путь один. */
function salesMirrorSheetSvg(html){
  var box=document.createElement('div');box.innerHTML=html;var svg=box.querySelector('svg');if(!svg)return html;
  var vb=(svg.getAttribute('viewBox')||'').trim().split(/[\s,]+/).map(Number);if(vb.length!==4||!(vb[2]>0))return html;
  var axis=vb[0]*2+vb[2],g=document.createElementNS('http://www.w3.org/2000/svg','g'),first=true;
  g.setAttribute('data-sheet-mirror',axis);g.setAttribute('transform','translate('+axis+' 0) scale(-1 1)');
  [].slice.call(svg.childNodes).forEach(function(n){var t=n.nodeType===1?n.tagName.toLowerCase():'';if(t==='defs'||t==='style'||t==='title'||first&&t==='rect'){first=false;return;}if(t)first=false;g.appendChild(n);});
  svg.appendChild(g);
  [].slice.call(g.querySelectorAll('text')).forEach(function(t){
    /* Поворот надписи — из всех её преобразований и групп: по первому «rotate» 6 у отверстия вставала вверх ногами и читалась как 9. */
    var c=1,q=0;for(var e=t;e&&e!==g;e=e.parentNode){var k=e.transform&&e.transform.baseVal&&e.transform.baseVal.consolidate(),m=k&&k.matrix;if(m){var c1=m.a*c+m.c*q,q1=m.b*c+m.d*q;c=c1;q=q1;}}
    var a=Math.atan2(q,c)*180/Math.PI;
    var x=parseFloat(t.getAttribute('x'))||0,y=parseFloat(t.getAttribute('y'))||0,size=parseFloat(t.getAttribute('font-size'))||parseFloat(t.style.fontSize)||12,own=t.getAttribute('transform')||'';
    var side=Math.abs(Math.abs(a%180)-90)<30;
    /* Стоячая подпись читается снизу вверх, как и была; остальные — слева направо, а якорь меняется местами. */
    if(side)t.setAttribute('transform',(own+' translate(0 '+(2*(y-size*.35)).toFixed(3)+') scale(1 -1)').trim());
    else{t.setAttribute('transform',(own+' translate('+(2*x)+' 0) scale(-1 1)').trim());
      var an=t.getAttribute('text-anchor')||t.style.textAnchor||'start';if(an!=='middle'){t.setAttribute('text-anchor',an==='end'?'start':'end');if(t.style.textAnchor)t.style.textAnchor='';}}
  });
  return box.innerHTML;
}
/* Прямоугольник размером с лайт — у прямоугольной формы без отверстий и
   вырезов (их места отсчитаны от угла формы, у меньшего стекла угол другой —
   такой лайт остаётся контуром). Обработки кромок и раскладка — формы. */
function salesStepLiteRect(shape,sl){
  if(!shape||shape.type!=='rectangle'||(shape.features||[]).length||(sl.points||[]).length!==4)return null;
  var b=fabEdgeBounds(sl.points),at=function(v,a,c){return Math.abs(v-a)<1e-6||Math.abs(v-c)<1e-6;};
  if(!sl.points.every(function(p){return at(p[0],b.minX,b.maxX)&&at(p[1],b.minY,b.maxY);}))return null;
  return normalizeShapeDef(Object.assign(JSON.parse(JSON.stringify(shape)),{w:String(b.maxX-b.minX),h:String(b.maxY-b.minY),lites:{}}));
}
/* Состав стоит СПРАВА от чертежа — так решил владелец, и это раскладка по
   умолчанию. Уступает она только там, где сама себе мешает: у лежачей фигуры
   узкая колонка режет чертёж по ширине, он не добирает и двух третей высоты, а
   низ листа уходит в пустоту. Тогда состав встаёт полосой наверх — и там он
   тоже справа — а чертёж забирает всю ширину.

   Сравнивать площади двух раскладок нельзя: полоса стоит листу около десятой
   части высоты, а колонка — трети ширины, и по площади полоса выигрывала
   всегда, даже у стоячей фигуры, которой колонка ничем не мешает. */
/* Чертёж внутри листа занимает всё отведённое место: пустые поля канвы
   обрезаются по фактическому содержимому, иначе фигура сидит в пустоте. */
function salesSheetFitDrawing(host){
  var svg=host&&host.querySelector('.sheet-field svg');if(!svg||!svg.getBBox)return;
  try{
    /* The first rect is only the white SVG canvas. Including it in getBBox()
       made the crop equal to the old viewBox, leaving the drawing small inside
       large invisible margins. The printed sheet already supplies white paper. */
    var background=svg.querySelector(':scope > rect:first-of-type');
    if(background&&background.getAttribute('x')==null&&background.getAttribute('y')==null)background.remove();
    var b=svg.getBBox();if(!(b.width>0&&b.height>0))return;
    /* По центру листа — сама деталь, а не весь чертёж с размерами: у круга,
       эллипса, треугольника габарит высоты стоит только слева, и деталь
       уезжала вправо (владелец, 28.09.2026: «больно на глаза»). Рамку
       расширяем так, чтобы середина контура стала серединой поля. */
    var glass=svg.querySelector('.shape-sheet-glass');
    if(glass){var gb=glass.getBBox(),flip=glass.closest('[data-sheet-mirror]'),cx=gb.x+gb.width/2;if(flip)cx=+flip.dataset.sheetMirror-cx;var hw=Math.max(cx-b.x,b.x+b.width-cx);
      if(gb.width>0&&hw>0)b={x:cx-hw,y:b.y,width:hw*2,height:b.height};}
    var m=Math.max(3,Math.min(b.width,b.height)*0.01);
    svg.setAttribute('viewBox',(b.x-m).toFixed(1)+' '+(b.y-m).toFixed(1)+' '+
      (b.width+m*2).toFixed(1)+' '+(b.height+m*2).toFixed(1));
  }catch(e){}
}
