/* =====================================================================
   sales/print-route  ·  путь стекла по станциям для печатного листа
   IN : строка заказа + заказ, либо одна фигура из библиотеки
   OUT: {lites:[{label,glass,stations:[{code,name,items:[…]}]}], merge}
   Правило: файл не считает цены и ничего не рисует. Только «что и где делают».

   Маршрут принадлежит СТЕКЛУ, а не юниту. Хендоф 9м: каждое стекло — отдельный
   объект со своим L-номером, ламинация и сборка пакета — точки слияния, где два
   номера сходятся. Поэтому у пакета столько полос маршрута, сколько лайтов, а
   станция слияния одна на лист. Когда L-номера появятся, каждая полоса просто
   получит свой номер — переделывать лист не придётся.
   ===================================================================== */

/* Порядок станций и связь операции со станцией берутся из справочника цеха, а
   не из списка в коде: станции переименуют, и это не должно требовать обхода
   файлов. */
function salesRouteStations(){
  return (DB.station||[]).slice().sort(function(a,b){return (+a.seq||0)-(+b.seq||0);});
}
function salesRouteStationName(code){
  var s=(DB.station||[]).find(function(x){return x.code===code;});
  if(!s)return code;
  return s.nameEn||s.name||'';
}
/* Станция берётся у РАБОТЫ — другого источника нет. Справочник операций цеха
   удалён 11 сентября 2026: работы несут и станцию, и момент маршрута, и цену
   одной строкой, включая шаги без цены (резка, печь, склейка, сборка пакета).
   Пока таблиц было две, маршрут и счёт читали разные источники. */
function salesRouteWork(code){
  return (DB.serviceRate||[]).find(function(x){return x&&x.id===code;})||null;
}
function salesRouteStationOf(code,fallback){
  var w=salesRouteWork(code);
  return (w&&w.station)||fallback;
}
/* Работа прайса у строки счёта FEATURE:<k> и у метки на поверхности — одна на маршрут, отмену юнита и отчёты. Раньше у каждого был свой
   список: станцию в карточке Patch, Clamp, Sandblast или зеркала сменили — маршрут шёл по старой, отмена и отчёт по новой
   (аудит 23.12.2026, №12). */
function salesFeatureWorkId(k){
  k=String(k||'');
  var id={radius:'radiusCorner',cutout:'cutout','notch-cnc':'notchCnc','notch-hand':'notchHand','mirror-sealant':'mirrorSealant'}[k];
  return id||(/^mirror-backer/.test(k)?'mirrorBacker':/^sandblast-pattern/.test(k)?'sandblastPattern':/^sandblast-/.test(k)?'sandblastFull':salesFoundWorkOfKey(k));
}
function salesMarkWorkId(f){return f.type==='mirrorbacker'?'mirrorBacker':f.type==='mirrorsealant'?'mirrorSealant':shapeSandblastCoverage(f)==='pattern'?'sandblastPattern':'sandblastFull';}
/* В карточке станции нет — общая: у фурнитуры Hinge, у работ по поверхности Sandblasting. */
function salesHardwareStation(kind){return salesRouteStationOf(kind,salesRouteStationOf('hinge',''));}
function salesFeatureStation(id){return SHAPE_FOUND_HARDWARE[id]?salesHardwareStation(id):id?salesRouteStationOf(id,/^(sandblast|mirror)/.test(id)?salesRouteStationOf('sandblasting',''):''):'';}
/* Кромочные операции названы ключами ПРАЙСА, а не кодами цеха: по этому же
   ключу считается цена, и станция обязана приезжать из той же строки. */
const SALES_ROUTE_EDGE_OP={'Rough Arris':'roughArris','Flat Polish':'flatPolish',
  'CNC Shape Polish':'cncShapePolish','Mitering':'miter','Beveling':'bevel',
  'Lami Polish':'lamiPolish','CNC Lami Polish':'cncLamiPolish'};
/* Запасного словаря станций у операций больше нет (этап 4, часть 3 плана
   Master Data): станцию даёт только карточка работы. Нет станции — операция
   не теряется молча, а встаёт в маршрут как «Not assigned» (salesRoutePush). */
/* Признак «только после склейки» — свойство работы; справочник операций снова
   запасной. Заведёт владелец ещё одну работу по склеенной кромке — маршрут
   узнает сам, списка кодов здесь нет. */
function salesRouteAfterMerge(code){
  var w=salesRouteWork(code);
  return !!(w&&w.afterMerge);
}

/* `work` — строка прайса, по которой станция встала в маршрут. Листу она не
   нужна, а проверке габарита нужна: у работы бывает своё ограничение, жёстче
   станции (фацет 70 × 100 на EDGE). Второго списка «какие работы на какой
   станции» не заводим — он разошёлся бы с маршрутом. */
function salesRoutePush(map,order,code,text,work){
  if(!text)return;
  if(!code){(map.__none||(map.__none=[])).push(text);return;}
  if(!map[code]){map[code]={code:code,name:salesRouteStationName(code),items:[],works:[]};order.push(code);}
  if(map[code].items.indexOf(text)<0)map[code].items.push(text);
  if(work&&map[code].works.indexOf(work)<0)map[code].works.push(work);
}

/* Метка в маршруте называет ЧТО делают, но не ГДЕ. Координаты («— A 12 · B 8»,
   «— A 12 from B») отсюда убраны 11 сентября 2026 по решению владельца: «убрать
   совсем, на чертеже всё видно». Позиция каждой метки стоит на производственном
   чертеже размерной цепочкой, и второй её экземпляр в строке маршрута только
   удлинял строку — а расходился бы с чертежом при первой же ручной правке
   привязки размера. */
function salesRouteMarkBase(item){
  if(item.type==='hole'){
    var d=fabParseDimStrict(item.diameter);
    return 'HOLE Ø '+(d.ok?shapeFrac16(d.v):String(item.diameter||''));
  }
  return String(shapeManufacturingItemTitle(item.type)||item.type).toUpperCase()+
    (item.model?' '+item.model:'');
}
/* Станция отверстия — у работы его диапазона диаметра (Data → Works). Порог
   «ручным сверлом до 1 3/4″» теперь граница диапазонов в карточках. */
function salesRouteHoleWork(diameter){
  var band=typeof salesPricingHoleBand==='function'?salesPricingHoleBand(diameter):null;
  return band?band.key:'';
}
function salesRouteHoleStation(diameter){
  return salesRouteStationOf(salesRouteHoleWork(diameter),'');
}

/* Стороны обработки: у прямоугольника и Smart — буквы; у DXF, 2D sketch и Custom букв нет, а их номера (seg1, E:PV1) цеху ничего не
   говорят (аудит 23.12.2026, №11) — пишем, сколько сторон; какие — на чертеже, у самой стороны (RA, FP). */
function salesRouteEdgeNames(ids){
  return ids.some(function(id){return /^(seg\d+|E:)/i.test(id);})?ids.length+(ids.length>1?' sides':' side'):ids.join(', ');
}
/* Один лайт: что с ним делают и на какой станции. */
function salesRouteLiteStations(shape,result,groups,heatTreatment,treatments,heatSoak){
  /* Геометрия фигуры здесь больше не нужна: её брали только ради координат
     метки, а координаты из строки убраны — они есть на чертеже. */
  var map={},order=[],heatMap={},heatOrder=[],postMap={},postOrder=[],afterMap={},afterOrder=[];

  var cut=result&&result.cutting&&result.cutting.valid?result.cutting:null;
  if(cut)salesRoutePush(map,order,salesRouteStationOf('cutting','CUT'),dimIn16(cut.width)+' × '+dimIn16(cut.height),'cutting');

  /* Кромка: группируем по операции — «A, B · Flat Polish», а не четыре строки. */
  var byOp={},opOrder=[],contourEdges=[],polished={};
  (groups||[]).forEach(function(g){
    if(contourEdges.indexOf(g.id)<0)contourEdges.push(g.id);
    if((g.ops||[]).some(function(op){return op&&(op.type==='Flat Polish'||op.type==='CNC Shape Polish');}))polished[g.id]=true;
    (g.ops||[]).forEach(function(op){
      var t=op&&op.type;if(!t)return;
      var key=salesServiceOpSignature(op);
      if(!byOp[key]){byOp[key]={op:op,edges:[]};opOrder.push(key);}
      if(byOp[key].edges.indexOf(g.id)<0)byOp[key].edges.push(g.id);
    });
  });
  opOrder.forEach(function(key){
    var group=byOp[key],op=group.op,t=op.type;
    /* Одинаковая операция по всему контуру не нуждается в перечне каждой
       стороны: станция получает короткое `EDGE - Rough Arris`. Если хотя бы
       одна сторона отличается, список остаётся и прямо показывает разницу. */
    var allEdges=contourEdges.length>0&&group.edges.length===contourEdges.length&&
      contourEdges.every(function(id){return group.edges.indexOf(id)>=0;});
    var code=SALES_ROUTE_EDGE_OP[t],station=salesRouteStationOf(code,''),text=(allEdges?'':salesRouteEdgeNames(group.edges)+' · ')+t;
    if(op.angle)text+=' '+op.angle+'°';
    if(op.width)text+=' · Width '+dimIn16(inch(op.width));
    if(op.side)text+=' · '+(op.side==='back'?'Back':'Front');
    /* Плиты уже отполированы в чистовой размер до закалки — после склейки
       кромку только выравнивают (владелец, 29.09.2026, вариант B). */
    if(shapeIsLamiOnlyOp(t)&&group.edges.every(function(id){return polished[id];}))text+=' · align only';
    /* Полировка склеенной кромки — второй заход на ту же станцию, уже ПОСЛЕ
       ламинации. Складываем её отдельно: в общей полосе она встала бы по seq
       станции, то есть до склейки, и лист печатал бы неправду. */
    if(salesRouteAfterMerge(code))salesRoutePush(afterMap,afterOrder,station,text,code);
    else salesRoutePush(map,order,station,text,code);
  });

  /* Тело стекла. Станция больше не одна на всё: сверловка и ЧПУ — два разных
     участка, и цеху нужно видеть, на чём деталь делают. Зонтичная станция FAB
     упразднена 11 сентября 2026, станция каждой работы записана в справочнике
     операций прямо, а не выводится из списка станков. */
  var hardware=salesRouteStationOf('hinge','');
  var cncCutout=salesRouteStationOf('cutout','');
  var cncRadius=salesRouteStationOf('radiusCorner','');
  /* Одинаковые метки — одной строкой с количеством. Раньше 21 отверстие
     3/8″ из DXF сливалось в одну строку «HOLE Ø 3/8», и на стикере не было
     видно, сколько их (владелец, 18.10.2026). */
  var marks=[],markBy={};
  (shape&&shape.manufacturingItems||[]).forEach(function(item){
    if(item.ask)return;
    var st=salesHardwareStation(item.type),work=item.type;
    if(item.type==='hole'){var d=fabParseDimStrict(item.diameter);st=salesRouteHoleStation(d.ok?d.v:0);work=salesRouteHoleWork(d.ok?d.v:0);}
    var base=salesRouteMarkBase(item),key=st+'|'+base+'|'+work,n=item.type==='hole'?shapeHoleCount(item):1;
    if(!markBy[key]){markBy[key]={st:st,base:base,work:work,n:0};marks.push(markBy[key]);}
    markBy[key].n+=n;
  });
  marks.forEach(function(m){salesRoutePush(map,order,m.st,(m.n>1?m.n+' × ':'')+m.base,m.work);});
  /* Нотч: способ выбирает владелец на каждом нотче, и от него зависит и цена,
     и станция. Здесь единственное место, где «руками или на станке» — решение
     продажи, а не цеха, поэтому строки две. */
  if(typeof ssNotchList==='function')ssNotchList(shape).forEach(function(n){
    var st=n.method==='cnc'?salesRouteStationOf('notchCnc',''):salesRouteStationOf('notchHand','');
    salesRoutePush(map,order,st,ssNotchLabel(n.method).toUpperCase()+' · '+n.corner.toUpperCase(),n.method==='cnc'?'notchCnc':'notchHand');
  });
  salesFoundRoute(shape).forEach(function(w){salesRoutePush(map,order,w.station,w.text,w.work);});
  var featHoles=[],featBy={};
  (shape&&shape.features||[]).forEach(function(f){
    if(f.type==='hole'){var fd=inch(f.diameter),fk='HOLE Ø '+dimIn16(fd);if(!featBy[fk]){featBy[fk]={d:fd,text:fk,n:0};featHoles.push(featBy[fk]);}featBy[fk].n++;}
  });
  featHoles.forEach(function(h){salesRoutePush(map,order,salesRouteHoleStation(h.d),(h.n>1?h.n+' × ':'')+h.text,salesRouteHoleWork(h.d));});
  (shape&&shape.features||[]).forEach(function(f){
    if(f.type==='hardware')salesRoutePush(map,order,hardware,'HARDWARE '+String(f.name||''));
    if(f.type==='cutout')salesRoutePush(map,order,cncCutout,'INTERNAL CUTOUT','cutout');
    if(f.type==='radius'&&inch(f.radius)>0)salesRoutePush(map,order,cncRadius,'RADIUS CORNER','radiusCorner');
  });

  /* Makeup несёт работы по поверхности независимо от геометрии и цены.
     Фрит наносится до печи, спандрел — после (контракт владельца). Работа —
     поле Work карточки фрита и спандрела (этап 4, часть 2). */
  (treatments||[]).forEach(function(t){
    var prod=mdById(t.kind==='frit'?'fritProduct':'spandrelProduct',t.spec.productId),work=prod&&prod.workId||'';
    if(t.kind==='frit')salesRoutePush(map,order,salesRouteStationOf(work,''),'Frit · '+t.where,work);
    if(t.kind==='spandrel')salesRoutePush(postMap,postOrder,salesRouteStationOf(work,''),t.text,work);
  });
  /* Печь и то, что она ставит. */
  var heatWork=heatTreatment==='HS'?'heat_strengthening':'tempering',heatStation=salesRouteStationOf(heatWork,'HEAT');
  if(heatTreatment&&heatTreatment!=='AN')
    salesRoutePush(heatMap,heatOrder,heatStation,
      heatTreatment==='HS'?'HEAT STRENGTHENING':'TEMPERING',heatWork);
  (shape&&shape.features||[]).forEach(function(f){
    /* Штамп ставит печь — на отожжённом лайте его быть не может. */
    if(f.type==='stamp'&&heatTreatment&&heatTreatment!=='AN')
      salesRoutePush(heatMap,heatOrder,heatStation,String(shapeStampText(f)).toUpperCase(),heatWork);
    /* Зеркальные позиции идут на тот же участок, что и пескоструй: это работа
       по поверхности после закалки. Отдельной станции у цеха под них нет. */
    if(shapeIsPointMark(f)&&f.type!=='stamp')salesRoutePush(postMap,postOrder,salesFeatureStation(salesMarkWorkId(f)),
      String(shapeSurfaceMarkLabel(f,shapeResultEdges(result))).toUpperCase(),salesMarkWorkId(f));
  });

  /* Печатаем в порядке маршрута цеха, а не в порядке заполнения. */
  var seq=salesRouteStations().map(function(s){return s.code;});
  function sorted(m,keys){
    return seq.filter(function(c){return m[c];}).concat(keys.filter(function(c){return seq.indexOf(c)<0;}))
      .map(function(c){return m[c];});
  }
  var out=sorted(map,order).concat(sorted(heatMap,heatOrder),heatSoak&&heatTreatment==='FT'?[{code:salesRouteStationOf('heat_soak','HEAT'),name:salesRouteStationName(salesRouteStationOf('heat_soak','HEAT')),operation:'heat_soak',items:['HEAT SOAK'],works:['heat_soak']}]:[],sorted(postMap,postOrder));
  return {list:out,after:afterOrder.map(function(c){return afterMap[c];}),
    unassigned:[].concat(map.__none||[],heatMap.__none||[],postMap.__none||[],afterMap.__none||[])};
}

function salesRouteHeatOf(pane){
  var ht=pane&&(typeof mdById==='function'?mdById('heatTreatment',pane.heatTreatmentId):null);
  var code=(ht&&(ht.code||ht.name))||String(pane&&pane.heatTreatmentId||'').replace(/^HT-/,'');
  return String(code||'AN').toUpperCase();
}

/* Общий контракт поверхности для маршрута и схемы. Внутренние грани ламината
   не получают выдуманных номеров: у них позиция Into film и конкретная ply.
   Неактивные поля прежнего Type не являются работами текущего стекла. */
function salesRouteSurfaceTreatments(pane,index,side){
  if(!pane)return [];
  var lam=pane.category==='laminated',ply=lam?(pane.laminated||{})[side]:pane;
  if(!ply)return [];
  var surfaces=salesPaneSurfaces(index),out=[];
  function add(kind,spec,surface,face,position){
    spec=spec||{};
    var product=kind==='coating'?null:mdById(kind==='frit'?'fritProduct':'spandrelProduct',spec.productId);
    /* Спандрел на маршрутном листе не называет ни себя, ни свой тип. Строка
       выглядела как `PAINT Spandrel · Silicone Spandrel · Black #3-818 · #2`,
       и владелец её сократил: «spandrel это и есть силикон спандрел, просто
       paint, цвет и сторону, всё». Станция уже зовётся PAINT — слово «Spandrel»
       рядом было чистым повтором, а тип у цеха один.

       ЦЕНА РЕШЕНИЯ, зафиксировать честно: пока в справочнике активна ещё и
       керамика, на листе она неотличима от силикона. Правильный ответ —
       выключить неиспользуемый тип в Master Data → Catalogues, а не возвращать
       слово в строку. */
    var parts=[];
    if(kind==='coating')parts.push(ply.visionType==='lowe'||ply.visionType==='reflective'?salesVisionTypeLabel(ply.visionType):'Coated side');
    else if(kind==='frit'){parts.push('Frit');if(product)parts.push(product.name||product.code);}
    /* У фрита цвет — это слово из своего короткого списка, у спандрела —
       строка палитры с кодом. Один и тот же ключ, два разных справочника. */
    if(spec.color)parts.push(kind==='spandrel'?spandrelColourText(spec.color,spec.colorNote):spec.color);
    if(kind==='frit'&&spec.pattern)parts.push(spec.pattern);
    var label=parts.join(' · ');
    var where=position==='in_film'?'Into film':surface?'#'+surface:'Surface not selected';
    var summary=(label?label+' · ':'')+where,text=summary;
    if(kind==='frit'){
      if(spec.dotMm!=null)text+=' · Dot Ø '+spec.dotMm+' mm';
      var margins=[];
      if(spec.marginW16!=null)margins.push('W '+dimIn16(spec.marginW16/16));
      if(spec.marginH16!=null)margins.push('H '+dimIn16(spec.marginH16/16));
      if(margins.length)text+=' · Margins '+margins.join(' / ')+(spec.marginFrom?' from '+spec.marginFrom:'');
      if(spec.marking)text+=' · Marking: '+spec.marking;
    }
    out.push({kind:kind,spec:spec,surface:surface||0,face:face||'',position:position||'',where:where,summary:summary,text:text});
  }
  if(!lam&&pane.category==='spandrel'){
    var sp=pane.spandrel||{},sf=normalizeSurface(sp.surface,surfaces);
    add('spandrel',sp,sf,sf===surfaces[0]?'out':sf===surfaces[1]?'in':'');
    return out;
  }
  var f=ply.frit||{};
  if(lam?f.enabled:pane.visionType==='frit'){
    var fs=lam?(f.position==='in_film'?0:salesLaminatedFritOutsideSurface(index,side)):normalizeSurface(f.surface,surfaces);
    var face=lam?((side==='outer')===(f.position!=='in_film')?'out':'in'):
      fs===surfaces[0]?'out':fs===surfaces[1]?'in':'';
    add('frit',f,fs,face,lam?f.position:'');
  }
  /* Сторона — у Low-E и Reflective и у любого стекла с Coated side в карточке (IGDB, 21.12.2026). */
  if(lam?salesPlyHasSide(ply):salesPaneHasSide(pane)){
    /* У плиты ламината грань покрытия хранится на ней самой: открытая грань
       (#N пакета) или к плёнке — так же, как фрит. */
    if(lam){
      var cp=ply.coatingPosition==='in_film'?'in_film':'outside';
      add('coating',{},cp==='in_film'?0:salesLaminatedFritOutsideSurface(index,side),(side==='outer')===(cp!=='in_film')?'out':'in',cp);
    }else{
      var cs=normalizeSurface(ply.coatingSurface,surfaces);
      add('coating',{},cs,cs===surfaces[0]?'out':cs===surfaces[1]?'in':'');
    }
  }
  return out;
}

/* Точка слияния: там, где два стекла становятся одним изделием. */
function salesRouteMerge(unitType,panes){
  if(unitType&&unitType!=='single')return salesRouteStationOf('igu_assembly','IGU');
  if((panes||[]).some(function(p){return p&&p.category==='laminated';}))return salesRouteStationOf('lamination','LAM');
  return '';
}

/* Точка слияния и всё, что идёт ПОСЛЕ неё, дописываются в конец полосы —
   вне сортировки по seq, ровно как сама станция слияния. Место работы при этом
   не меняется: полировка склейки остаётся на EDGE, меняется только момент. */
function salesRouteAppendMerge(lites,merge,work){
  var name=merge?salesRouteStationName(merge):'';
  lites.forEach(function(l){
    if(merge&&!l.stations.some(function(s){return s.code===merge;}))
      l.stations.push({code:merge,name:name,items:[name],works:work?[work]:[]});
    (l.afterMerge||[]).forEach(function(s){l.stations.push(s);});
    delete l.afterMerge;
  });
  return lites;
}
function salesPrintRoute(line,order,shape,result){
  order=salesOrderArg(order);
  var lites=[],merge='';
  var mk=(line&&order&&typeof salesMakeupById==='function')?salesMakeupById(order,line.makeupId):null;
  if(mk&&typeof salesEffectiveProductionSnapshot==='function'){
    var plan=salesEffectiveCuttingPlan(line,shape,order),snap=plan.snapshot||salesEffectiveProductionSnapshot(line,shape,order);
    var views=(snap&&snap.lites)||[];
    views.forEach(function(v,i){
      var pane=(mk.panes||[])[i],lam=pane&&pane.category==='laminated';
      var liteShape=v.shape||shape,liteResult=liteShape===shape?result:ShapeModule.compute(liteShape);
      var surfaces=salesShapeSurfaces(line,v.ownShape?v.index:null,order);
      var cut=(plan.lites||[]).find(function(c){return c.index===v.index;});
      liteResult=Object.assign({},liteResult,{cutting:cut?{valid:true,width:cut.cutW,height:cut.cutH}:null});
      (lam?salesLamSides(pane):['']).forEach(function(side){
        var glass=lam?(pane.laminated||{})[side]:pane,ht=salesRouteHeatOf(glass);
        var treatments=salesRouteSurfaceTreatments(pane,i,side);
        /* Sandblast — только стеклу, чья это поверхность (sales/mark-surface). */
        var st=salesRouteLiteStations(salesGlassMarks(liteShape,surfaces,salesGlassSurfaces(pane,i,side)),liteResult,v.groups,ht,treatments,glass&&glass.heatSoak);
        var g=glass&&glassProductById(glass.glassProductId);
        /* Покупное стекло или стекло клиента (галочка «We cut it» снята):
           пропускается только резка, остальное — по сервисам лайта, в обычном
           порядке станций: «если только CNC — только это» (владелец,
           14.10.2026). Своей кромки по умолчанию у него нет (orders.js). */
        if(g&&g.cut===false){var cutCode=salesRouteStationOf('cutting','CUT');st.list=st.list.filter(function(s){return s.code!==cutCode;});}
        var row={label:(v.label||('Lite '+(i+1)))+(side?salesLamLetter(pane,side):''),
          glass:(g?(glassShortName(g)||g.name):'')+' · '+ht+(glass&&glass.heatSoak&&ht==='FT'?' + HST':''),stations:st.list,afterMerge:st.after,unassigned:st.unassigned,
          /* Размер реза этого стекла — для проверки габарита станций; лист его не печатает. */
          cut:cut?{width:cut.cutW,height:cut.cutH}:null};
        if(lam)salesRouteAppendMerge([row],salesRouteStationOf('lamination','LAM'),'lamination');
        lites.push(row);
      });
    });
    merge=salesRouteMerge(mk.unitType,mk.panes);
    salesRouteAppendMerge(lites,merge,merge?(mk.unitType&&mk.unitType!=='single'?'igu_assembly':'lamination'):'');
    /* Ступенчатый юнит: доп. силикон по ступеньке — работа сборки (sales/
       step-unit). Пункт кладётся в саму станцию сборки: отдельный шаг после
       неё дал бы второй IGU в маршруте. */
    var step=merge&&typeof salesShapeStepInfo==='function'?salesShapeStepInfo(shape,line,order):null;
    if(step&&step.step){
      var stepText='Step unit · '+salesStepSealLabel(shape);
      lites.forEach(function(l){var st=l.stations.find(function(s){return s.code===merge;});if(st&&st.items.indexOf(stepText)<0)st.items.push(stepText);});
    }
    /* Muntin — коротко, в сборке: ширина и цвет (владелец, 14.12.2026: «просто мунтин ширина и цвет, остальное найдут на
       чертежах»). */
    var bar=mk.unitType&&mk.unitType!=='single'&&typeof salesMuntinRouteText==='function'?salesMuntinRouteText(shape):'';
    if(bar)lites.forEach(function(l){var st=l.stations.find(function(s){return s.code===merge;});if(st&&st.items.indexOf(bar)<0)st.items.push(bar);});
    /* Работы Master Data, добавленные к строке руками (sales/extra-services). */
    if(typeof salesExtraServiceRoute==='function')salesExtraServiceRoute(lites,line,merge);
  }
  /* Фигура из библиотеки заказа не имеет: маршрут строится по ней самой. */
  if(!lites.length){
    var groups=((result&&result.edges)||[]).map(function(g){
      return {id:g.id,length:g.length,
        ops:(typeof shapeEdgeOps==='function'?shapeEdgeOps(shape,g.id):[])};
    });
    var st0=salesRouteLiteStations(shape,result,groups,'');
    lites=[{label:'',glass:'',stations:st0.list,afterMerge:st0.after,unassigned:st0.unassigned}];
    /* Даже без слияния хвост обязан доехать: иначе строка молча потеряется. */
    salesRouteAppendMerge(lites,'');
  }
  return {lites:lites,merge:merge,mergeName:merge?salesRouteStationName(merge):''};
}

/* Операции строки без станции: работа без станции в карточке или её нет в
   Works. Маршрут их не теряет молча — заказ предупреждает на Save, лист
   печатает NO STATION. */
function salesRouteUnassigned(line,order){
  var shape=line&&typeof salesLineGeometryShape==='function'?salesLineGeometryShape(line):null,out=[];
  if(!shape)return out;
  salesPrintRoute(line,order,shape,ShapeModule.compute(shape)).lites.forEach(function(l){
    (l.unassigned||[]).forEach(function(t){if(out.indexOf(t)<0)out.push(t);});
  });
  return out;
}
function salesRouteUnassignedWarnings(order){
  var out=[];
  (order&&order.lines||[]).forEach(function(line,i){
    var t=salesRouteUnassigned(line,order);
    if(t.length)out.push('Line '+(i+1)+(line.mark?' ('+line.mark+')':'')+' · no station: '+t.join(', '));
  });
  return out;
}
