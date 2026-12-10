/* =====================================================================
   erp/masterdata/hardware  ·  masterdata-1.0
   Справочник фурнитуры: ВИДЫ (петля, зажим, патч, …) и МОДЕЛИ (Vienna 180).
   IN : —
   OUT: DEFAULT.hardwareKind · DEFAULT.hardwareModel (с шаблонами CRL) · нормализация DB · hardwareMakers ·
        hardwareModelByName
   Правило: файл не знает про цены, клиентов и заказы. Только вход→выход.

   ПОЧЕМУ В СПРАВОЧНИКЕ ТОЛЬКО ИМЯ, А НЕ ГЕОМЕТРИЯ ПОСАДОЧНОГО МЕСТА

   Решение владельца 31 августа 2026, дословно: «у нас нет машины которая
   считает геометрию и потом вырезает петли — это делает человек, у него есть
   заготовленные шаблоны петель, он видит например Vienna 180 и использует тот
   шаблон». Значит цеху нужно ЧТО и ГДЕ, а не как вырезать: название модели
   плюс расстояние по кромке. Рисовать вырез под петлю ERP не должна — она бы
   выдумала размеры, которых никто не проверял, и они уехали бы в файл реза.

   Отсюда главное следствие: петля, зажим и патч остаются МЕТКАМИ на чертеже
   (manufacturingItems) и по-прежнему не меняют Cutting Shape / Cutting DXF.
   Меняет рез только настоящая геометрия — внутренний вырез и радиусный угол.

   Когда появится станок, который режет посадочные места, к записи модели
   доцепится геометрия шаблона, и те же самые метки начнут отдавать вырезы.
   Заказы переделывать не придётся: в них уже лежит id модели и её имя.

   09.12.2026 владелец: «как в Smart glass» — у модели есть шаблон выреза с
   размерами (вид и числа, `cutout`, рисует shape/hw-cutout), производитель
   (`maker`) и ссылка на его страницу (`link`). Вырез рисуется на чертеже и
   правится в заказе только для заказа; Cutting Shape и файл станка НЕ меняются.
   Модель без чисел — по-прежнему только имя (метка). Заводские модели CRL —
   по листам шаблонов, присланным владельцем (числа сверены им по таблице).

   ПОЧЕМУ ВИДЫ — ТАБЛИЦА, А НЕ КОНСТАНТА В КОДЕ

   Просьба владельца: «создать так, чтобы я потом мог добавлять информацию о
   петлях, пивотах и клемах и прочее». Пивота в списке нет вовсе — значит
   добавлять придётся не только модели, но и сами виды. Список видов, зашитый
   в код, означал бы правку кода на каждую новую железку.

   ЧТО ХРАНИТ ЗАКАЗ. Строка заказа хранит id модели И её имя на момент выбора.
   Имя — снимок: справочник можно переименовать, а старый заказ обязан
   показывать то, что заказывали. Тот же приём, что со ставками каталога.
   ===================================================================== */

/* Код вида — латиница, потому что он уезжает в тип метки на чертеже и в ключ
   прайса (`MI:hinge`). Имя вида может быть любым, код — нет. */
const HW_CODE_RE=/^[a-z][a-z0-9_-]{0,23}$/;
/* Размещение подтверждено одно: фурнитура ставится на готовую кромку. Точка
   внутри стекла — это отверстие, у него своя единица и свой прайс по диаметру.
   Появится железка, которую ставят иначе, — здесь добавится второе значение,
   и вместе с ним ветка размещения в редакторе. Заводить её сейчас «на всякий
   случай» нельзя: непроверенная ветка размещения — это неверный чертёж. */
const HW_PLACES=['edge'];

function hwStr(v){return String(v==null?'':v).trim();}
function hwCode(v){return hwStr(v).toLowerCase().replace(/\s+/g,'-');}
function hwNewId(prefix){
  if(typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function')return prefix+crypto.randomUUID();
  return prefix+Date.now().toString(36)+Math.random().toString(36).slice(2,10);
}
/* Короткий код на чертеже. HNG и CLMP уже стоят на старых чертежах и в прайсе
   (`HNGS`, `CLMP`), поэтому у заводских видов они именно такие. */
function hwShort(v,fallback){
  var s=hwStr(v).toUpperCase().replace(/[^A-Z0-9]/g,'');
  return s?s.slice(0,6):String(fallback||'').toUpperCase().slice(0,6);
}

/* Заводские виды. `system:true` означает «строка пришла из кода». Признак
   информационный: он не даёт прав ни коду, ни владельцу — заводскую строку
   можно переименовать и удалить наравне с любой другой. */
/* Имена заводских видов английские в обеих колонках: в цеху фурнитуру называют
   по-английски (Vienna 180, PH20, SCU4), и русский ярлык рядом с ними читался бы
   как другая сущность. Владелец может переименовать вид в справочнике. */
DEFAULT.hardwareKind=[
 {code:'hinge',name:'Hinge',nameEn:'Hinge',short:'HNG',place:'edge',active:true,system:true,note:''},
 {code:'clamp',name:'Clamp',nameEn:'Clamp',short:'CLMP',place:'edge',active:true,system:true,note:''},
 {code:'patch',name:'Patch',nameEn:'Patch',short:'PATCH',place:'edge',active:true,system:true,note:''}
];
/* Модели из списка владельца (31 августа 2026). Имена записаны ровно так, как
   он их прислал: по этому имени человек в цеху находит свой шаблон, и
   «причёсанное» имя означало бы, что он ищет не то.

   `Zoom` есть и у зажимов, и у патчей — это разные изделия одного бренда,
   поэтому у них разные id и разные виды.

   Строки `Custom` из списка сюда НЕ попадают: «своя модель» — это не позиция
   каталога, а ввод текстом в самой метке. Иначе в справочнике завелись бы три
   одинаковые строки-заглушки, на которые ссылались бы разные заказы. */
DEFAULT.hardwareModel=[
 {id:'hw-hinge-vienna-180',   kind:'hinge',name:'Vienna 180',    series:'Vienna',thickness:'',supplierCode:'',active:true,system:true,note:''},
 {id:'hw-hinge-vienna-135-45',kind:'hinge',name:'Vienna 135 / 45',series:'Vienna',thickness:'',supplierCode:'',active:true,system:true,note:''},
 {id:'hw-hinge-vienna-90',    kind:'hinge',name:'Vienna 90',     series:'Vienna',thickness:'',supplierCode:'',active:true,system:true,note:''},
 {id:'hw-hinge-vienna-37',    kind:'hinge',name:'Vienna 37',     series:'Vienna',thickness:'',supplierCode:'',active:true,system:true,note:''},
 {id:'hw-hinge-geneva-180',   kind:'hinge',name:'Geneva 180',    series:'Geneva',thickness:'',supplierCode:'',active:true,system:true,note:''},
 {id:'hw-hinge-geneva-135-45',kind:'hinge',name:'Geneva 135 / 45',series:'Geneva',thickness:'',supplierCode:'',active:true,system:true,note:''},
 {id:'hw-hinge-geneva-90',    kind:'hinge',name:'Geneva 90',     series:'Geneva',thickness:'',supplierCode:'',active:true,system:true,note:''},
 {id:'hw-hinge-geneva-37',    kind:'hinge',name:'Geneva 37',    series:'Geneva',thickness:'',supplierCode:'',active:true,system:true,note:''},
 {id:'hw-clamp-scu4',    kind:'clamp',name:'SCU4',    series:'',thickness:'',supplierCode:'',active:true,system:true,note:''},
 {id:'hw-clamp-uc77',    kind:'clamp',name:'UC77',    series:'',thickness:'',supplierCode:'',active:true,system:true,note:''},
 {id:'hw-clamp-zoom',    kind:'clamp',name:'Zoom',    series:'',thickness:'',supplierCode:'',active:true,system:true,note:''},
 {id:'hw-clamp-zenzone', kind:'clamp',name:'ZenZone', series:'',thickness:'',supplierCode:'',active:true,system:true,note:''},
 {id:'hw-patch-ph20',    kind:'patch',name:'PH20',    series:'',thickness:'',supplierCode:'',active:true,system:true,note:''},
 {id:'hw-patch-zoom',    kind:'patch',name:'ZOOM',    series:'',thickness:'',supplierCode:'',active:true,system:true,note:''}
];

function normalizeHardwareKind(raw){
  raw=raw&&typeof raw==='object'?raw:{};
  var code=hwCode(raw.code);if(!HW_CODE_RE.test(code))return null;
  var name=hwStr(raw.name),nameEn=hwStr(raw.nameEn);
  if(!name&&!nameEn)return null;
  return {code:code,name:name||nameEn,nameEn:nameEn||name,
    short:hwShort(raw.short,code),
    place:HW_PLACES.indexOf(raw.place)>=0?raw.place:'edge',
    active:raw.active!==false,system:raw.system===true,note:hwStr(raw.note)};
}
/* Короткое имя модели для чертежа. Серия сокращается до трёх букв, остальное
   идёт как есть без пробелов: `Geneva 37` → `GEN37`, `Vienna 135 / 45` →
   `VIE135/45`, `SCU4` → `SCU4`. Это заготовка, а не правило на все времена:
   поле `short` у модели перебивает вывод. */
function hwModelShortText(v){return hwStr(v).toUpperCase().replace(/\s+/g,'').replace(/[^A-Z0-9/._-]/g,'');}
function hwDeriveModelShort(name,series){
  var n=hwStr(name),s=hwStr(series);
  if(s&&n.toLowerCase().indexOf(s.toLowerCase())===0)
    return hwModelShortText(s.slice(0,3)+n.slice(s.length)).slice(0,10);
  return hwModelShortText(n).slice(0,10);
}
function normalizeHardwareModel(raw){
  raw=raw&&typeof raw==='object'?raw:{};
  var name=hwStr(raw.name);if(!name)return null;
  var kind=hwCode(raw.kind);if(!HW_CODE_RE.test(kind))return null;
  return {id:hwStr(raw.id)||hwNewId('hw-'),kind:kind,name:name.slice(0,60),
    series:hwStr(raw.series).slice(0,40),
    /* Короткое имя для чертежа: `Geneva 37` не влезает в подпись у метки, а
       `GEN37` читается и с экрана, и с бумаги. Пустое поле означает «вывести
       автоматически» — свою форму владелец вписывает сам. */
    short:hwModelShortText(raw.short).slice(0,10),
    /* Толщина стекла и артикул поставщика — справка для менеджера, а не
       расчётные поля: владелец назвал их необязательными, а считать по строке
       вроде «3/8″ · 1/2″» всё равно нечего. */
    thickness:hwStr(raw.thickness).slice(0,40),
    supplierCode:hwStr(raw.supplierCode).slice(0,40),
    active:raw.active!==false,system:raw.system===true,note:hwStr(raw.note).slice(0,200),
    /* Производитель — свой список владельца (CRL и другие); ссылка — только http(s), открывается в новой вкладке. */
    maker:hwStr(raw.maker).slice(0,40),link:hwLink(raw.link),
    cutout:typeof shapeHwCutNormalize==='function'?shapeHwCutNormalize(raw.cutout,true):null};
}
function hwLink(v){var s=hwStr(v).slice(0,400);return /^https?:\/\/[^\s"'<>]+$/i.test(s)?s:'';}
/* Шаблоны CRL (09.12.2026) — по листам, присланным владельцем; каждая модель со своими числами, варианты одного листа —
   отдельные модели с подписью (Regular / Tight, Mouse-ear / Rectangular, Door / Fixed panel / Mitered panel). */
var HW_CRL='https://www.crlaurence.com/All-Products/Shower-Hardware/Shower-Door-Hinges/';
function hwCrlNotch(d,l,h,e,c){return {type:'notch',corners:'holes',depth:d,length:l,hole:h,toCentre:e,centres:c};}
function hwCrlRect(d,l){return {type:'notch',corners:'radius',depth:d,length:l,r:.25};}
function hwCrlHoles(h,e,c){return {type:'holes',count:2,hole:h,toCentre:e,centres:c};}
(function(){
  var G=HW_CRL+'Geneva-Hinges/Geneva-Hinges---',P=HW_CRL+'Pinnacle-Hinges/Pinnacle-Hinges---',V=HW_CRL+'Vienna-Hinges/Vienna-Hinges---';
  var gen=hwCrlNotch(1.75,2.5,.625,1.5,2.25),vie=hwCrlNotch(1.8125,3,.625,1.5625,2.75);
  var L={
    GEN037:G+'Full-Back/CRL-Polished-Chrome-Geneva-037-Series-Wall-Mount-Full-Back-Plate-Standard-Hinge/p/GEN037CH',
    GEN044:G+'Offset-Back/CRL-Polished-Chrome-Geneva-044-Series-Wall-Mount-Offset-Back-Plate-Hinge/p/GEN044CH',
    GEN180:G+'Glass-To-Glass/CRL-Polished-Chrome-Geneva-180-Series-180-Degree-Glass-to-Glass-Standard-Hinge/p/GEN180CH',
    GEN537:G+'Full-Back/CRL-Polished-Chrome-Geneva-537-Series-Wall-Mount-Full-Back-Plate-Standard-Hinge-With-5-Degree-Offset/p/GEN537CH',
    GEN544:G+'Offset-Back/CRL-Polished-Chrome-Geneva-544-Series-Wall-Mount-Offset-Back-Plate-Hinge/p/GEN544CH',
    GEN580:G+'Glass-To-Glass/CRL-Polished-Chrome-Geneva-580-Series-180-Degree-Glass-to-Glass-Hinge-with-5-Degree-Offset/p/GEN580CH',
    GEN074:G+'Short-Back/CRL-Chrome-Geneva-074-Series-Wall-Mount-Short-Back-Plate-Hinge/p/GEN074CH',
    GEN045:G+'Glass-To-Glass/CRL-Chrome-Geneva-045-Series-135%C2%BA-Glass-to-Glass-Hinge/p/GEN045CH',
    GEN092:G+'Glass-To-Glass/CRL-Polished-Chrome-Geneva-092-Series-90-Degree-Glass-to-Glass-Hinge/p/GEN092CH',
    PIN037:P+'%27H%27-Back/CRL-Polished-Chrome-Pinnacle-037-Series-Wall-Mount-%27H%27-Back-Plate-Hinge/p/P1N037CH',
    PIN180:P+'Glass-To-Glass/CRL-Polished-Chrome-Pinnacle-180-Series-180-Degree-Glass-to-Glass-Standard-Hinge/p/P1N180CH',
    PIN092:P+'Glass-To-Glass/CRL-Polished-Chrome-Pinnacle-092-Series-90-Degree-Glass-to-Glass-Hinge/p/P1N092CH',
    PIN045:P+'Glass-To-Glass/CRL-Polished-Chrome-Pinnacle-045-Series-135-Degree-Glass-to-Glass-Standard-Hinge/p/P1N045CH',
    VIE037:V+'Full-Back/CRL-Polished-Chrome-Vienna-037-Series-Wall-Mount-Full-Back-Plate-Hinge/p/V1E037CH',
    VIE044:V+'Offset-Back/CRL-Polished-Chrome-Vienna-044-Series-Wall-Mount-Offset-Back-Plate-Hinge/p/V1E044CH',
    VIE074:V+'Short-Back/CRL-Polished-Chrome-Vienna-074-Series-Wall-Mount-Short-Back-Plate-Hinge/p/V1E074CH',
    VIE180:V+'Glass-To-Glass/CRL-Chrome-Vienna-180-Series-Glass-to-Glass-Hinge/p/V1E180CH',
    VIE092:V+'Glass-To-Glass/CRL-Polished-Chrome-Vienna-092-Series-90-Degree-Glass-to-Glass-Hinge/p/V1E092CH',
    VIE045:HW_CRL+'Glass-to-Glass-Hinges/Glass-To-Glass/Vienna-Hinges---Glass-To-Glass/CRL-Polished-Chrome-Vienna-045-Series-135-Degree-Glass-to-Glass-Hinge/p/V1E045CH'};
  var seeds=[
    ['GEN037','Geneva',gen],['GEN044','Geneva',gen],['GEN180','Geneva',gen],['GEN537','Geneva',gen],['GEN544','Geneva',gen],['GEN580','Geneva',gen],
    ['GEN074','Geneva',gen,'Regular','R'],['GEN074','Geneva',hwCrlNotch(1.875,2.5,.625,1.625,2.25),'Tight','T'],
    ['GEN045','Geneva',hwCrlNotch(1.9375,2.5,.75,1.6875,2.25)],['GEN092','Geneva',hwCrlHoles(.625,1.4375,2.25)],
    ['PIN037','Pinnacle',gen],['PIN180','Pinnacle',gen],['PIN092','Pinnacle',gen,'Door','D'],['PIN092','Pinnacle',hwCrlHoles(.625,1.4375,2.25),'Fixed panel','F'],
    ['PIN045','Pinnacle',hwCrlNotch(1.75,2.5,.75,1.5,2.25),'Door','D'],['PIN045','Pinnacle',hwCrlNotch(1.9375,2.5,.75,1.6875,2.25),'Mitered panel','M'],
    ['VIE037','Vienna',vie,'Mouse-ear','ME'],['VIE037','Vienna',hwCrlRect(1.8125,3),'Rectangular','R'],
    ['VIE044','Vienna',vie,'Mouse-ear','ME'],['VIE044','Vienna',hwCrlRect(1.8125,3),'Rectangular','R'],
    ['VIE074','Vienna',hwCrlNotch(1.9375,3,.625,1.6875,2.75),'Mouse-ear','ME'],['VIE074','Vienna',hwCrlRect(1.9375,3),'Rectangular','R'],
    ['VIE180','Vienna',vie,'Mouse-ear','ME'],['VIE180','Vienna',hwCrlRect(1.8125,3),'Rectangular','R'],
    ['VIE092','Vienna',vie,'Door','D'],['VIE092','Vienna',hwCrlHoles(.625,1.4375,2.0625),'Fixed panel','F'],
    ['VIE045','Vienna',vie,'Door','D'],['VIE045','Vienna',hwCrlNotch(2.25,3,.625,2,2.75),'Mitered panel','M']];
  seeds.forEach(function(q){
    DEFAULT.hardwareModel.push({id:'hw-hinge-'+q[0].toLowerCase()+(q[4]?'-'+q[4].toLowerCase():''),kind:'hinge',name:q[0]+(q[3]?' · '+q[3]:''),series:q[1],
      short:q[0]+(q[4]?'-'+q[4]:''),thickness:'',supplierCode:'',active:true,system:true,note:'',maker:'CRL',link:L[q[0]],cutout:q[2]});
  });
  /* PH20 — верхний патч (владелец: «PH20 — это ТОП патчи»; остальные PH20B, PH10C… — копии, не нужны). Модель уже была
     именем — числа листа CRL дописываются к ней. */
  var ph=DEFAULT.hardwareModel.find(function(m){return m.id==='hw-patch-ph20';});
  if(ph)Object.assign(ph,{maker:'CRL',link:'https://www.crlaurence.com/All-Products/Glass-Entrance-&-Interior-Systems/Patch-Fitting-Glass-Door-Systems/Top-&-Bottom-Door-Patch-Fittings/Top-&-Bottom-Door-Patch-Fittings---North-American-Series/CRL-Brushed-Stainless-Top-Door-Patch-Fitting-With-1NT303-Insert/p/PH20ABS',
    cutout:{type:'patch',depth:1.4375,flat:2.6875,r1:3.15625,r2:2.15625,hole:.75,holeAlong:5.8125,holeIn:1.40625}});
})();
/* Заводской засев идёт ОДИН раз на версию, а не при каждой загрузке. Разница
   принципиальная: удалённую владельцем заводскую модель обратно не возвращает.
   Строка, которая после удаления приходит снова, читается как поломка, и
   владелец удалял бы её каждое утро.

   Версия живёт В ДАННЫХ (как refVersion), поэтому чужой импорт со старым
   справочником тоже досеется. Когда в код добавят новые заводские строки —
   поднять HW_SEED_VERSION: они приедут один раз, вместе с теми, что владелец
   успел удалить. Это цена того, что список удалённых нигде не хранится.

   Именно поэтому hardwareKind / hardwareModel НЕ входят в REFERENCE_TABLES:
   там пересев заменяет таблицу целиком и стёр бы записи владельца (erp/data). */
const HW_SEED_VERSION=3;
DEFAULT.hardwareSeed=0;
function normalizeHardwareCatalog(){
  if(!Array.isArray(DB.hardwareKind))DB.hardwareKind=[];
  var kSeen=Object.create(null);
  DB.hardwareKind=DB.hardwareKind.map(normalizeHardwareKind).filter(function(k){
    if(!k||kSeen[k.code])return false;kSeen[k.code]=true;return true;});
  if(!Array.isArray(DB.hardwareModel))DB.hardwareModel=[];
  var mSeen=Object.create(null);
  DB.hardwareModel=DB.hardwareModel.map(normalizeHardwareModel).filter(function(m){
    if(!m||mSeen[m.id])return false;mSeen[m.id]=true;return true;});
  var have=Number.isInteger(+DB.hardwareSeed)?+DB.hardwareSeed:0;
  if(have<HW_SEED_VERSION){
    DEFAULT.hardwareKind.forEach(function(seed){
      if(!kSeen[seed.code]){DB.hardwareKind.push(normalizeHardwareKind(seed));kSeen[seed.code]=true;}
    });
    DEFAULT.hardwareModel.forEach(function(seed){
      if(!mSeen[seed.id]){DB.hardwareModel.push(normalizeHardwareModel(seed));mSeen[seed.id]=true;return;}
      /* Заводская модель, которая была только именем (PH20), получает шаблон один раз; правку владельца не трогаем. */
      var row=DB.hardwareModel.find(function(m){return m.id===seed.id;}),n=normalizeHardwareModel(seed);
      if(row&&row.system&&!row.cutout&&n.cutout){row.cutout=n.cutout;if(!row.maker)row.maker=n.maker;if(!row.link)row.link=n.link;}
    });
    DB.hardwareSeed=HW_SEED_VERSION;
  }
  /* Модель без своего вида НЕ выбрасывается: вид могли выключить или
     переименовать, а вместе с моделью ушла бы ссылка из старого заказа. Она
     остаётся видимой на экране справочника и чинится там же — тот же приём,
     что с осиротевшей строкой поставки (см. erp/masterdata/glass). */
}

function hardwareKindRow(code){
  code=hwCode(code);
  return (DB.hardwareKind||[]).find(function(k){return k.code===code;})||null;
}
function hardwareKinds(includeInactive){
  return (DB.hardwareKind||[]).filter(function(k){return includeInactive||k.active!==false;});
}
/* Имя вида на языке интерфейса. Не перевод словарём: обе колонки заполнены в
   данных, язык только выбирает нужную (тот же приём, что sfName). */
function hardwareKindName(code){
  var k=hardwareKindRow(code);
  if(!k)return String(code==null?'':code);
  return k.nameEn||k.name||'';
}
function hardwareKindShort(code){
  var k=hardwareKindRow(code);
  return k?k.short:hwShort(code,code);
}
function hardwareKindIsKnown(code){return !!hardwareKindRow(code);}
function hardwareModelById(id){
  id=hwStr(id);if(!id)return null;
  return (DB.hardwareModel||[]).find(function(m){return m.id===id;})||null;
}
/* Список моделей вида для выпадашки. Сортировка: серия, затем имя — так
   Vienna 90 / 135 / 180 стоят рядом, а не вперемешку с Geneva. */
function hardwareModelsFor(kind,includeInactive){
  kind=hwCode(kind);
  return (DB.hardwareModel||[]).filter(function(m){
    return m.kind===kind&&(includeInactive||m.active!==false);
  }).sort(function(a,b){
    var s=String(a.series||'').localeCompare(String(b.series||''));
    return s||String(a.name||'').localeCompare(String(b.name||''));
  });
}
/* Имя модели для показа. Приоритет — снимок в самой метке: справочник могли
   переименовать после того, как заказ приняли. */
function hardwareItemModelName(item){
  if(!item)return '';
  var snapshot=hwStr(item.model);if(snapshot)return snapshot;
  var row=hardwareModelById(item.modelId);
  return row?row.name:'';
}
/* Что уходит на чертёж. Приоритет: своё поле модели → автовывод из её имени →
   вывод из имени-снимка самой метки (модель могли удалить из справочника). */
function hardwareModelShort(row){
  if(!row)return '';
  return row.short||hwDeriveModelShort(row.name,row.series);
}
function hardwareItemModelShort(item){
  if(!item)return '';
  if(item.modelShort)return item.modelShort;
  var row=hardwareModelById(item.modelId);
  if(row)return hardwareModelShort(row);
  return hwDeriveModelShort(hwStr(item.model),'');
}
/* Производители для списка Maker: свои из моделей, CRL — всегда. */
function hardwareMakers(){
  var seen={CRL:1},out=['CRL'];
  (DB.hardwareModel||[]).forEach(function(m){var k=hwStr(m.maker);if(k&&!seen[k]){seen[k]=1;out.push(k);}});
  return out;
}
function hardwareModelByName(name,kind){
  var n=hwStr(name).toLowerCase();if(!n)return null;kind=hwCode(kind);
  return (DB.hardwareModel||[]).find(function(m){return m.name.toLowerCase()===n&&(!kind||m.kind===kind);})||null;
}
function hardwareItemIsCustomModel(item){
  return !!(item&&!hwStr(item.modelId)&&hwStr(item.model));
}
