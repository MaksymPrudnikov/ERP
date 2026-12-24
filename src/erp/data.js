/* =====================================================================
   erp/data  ·  erp-1.0
   Справочники прототипа, дефолтные данные, нормализация после загрузки.
   IN : localStorage / импорт JSON
   OUT: DB
   Правило: файл не знает про цены, клиентов и заказы. Только вход→выход.
   ===================================================================== */

function normalizeSalesModules(){
  if(!Array.isArray(DB.shapeDef))DB.shapeDef=[];
  var shapeIds=Object.create(null);
  function uniqueId(raw){
    var id=String(raw==null?'':raw).trim();
    if(!id||shapeIds[id]){do{id=newShapeId();}while(shapeIds[id]);}
    shapeIds[id]=true;return id;
  }
  DB.shapeDef=DB.shapeDef.map(function(s,i){
    var src=s&&typeof s==='object'?s:{},legacy=Array.isArray(src.points)&&src.points.length>=3;
    if(legacy&&!src.type){
      var xs=src.points.map(function(p){return +p.x||0}),ys=src.points.map(function(p){return +p.y||0}),minX=Math.min.apply(null,xs),minY=Math.min.apply(null,ys);
      src=Object.assign({},src,{type:'polygon',w:String(Math.max.apply(null,xs)-minX||48),h:String(Math.max.apply(null,ys)-minY||36),polygon:src.points.map(function(p,n){return {id:'PV'+(n+1),x:String((+p.x||0)-minX),y:String((+p.y||0)-minY)};})});
    }
    var out=normalizeShapeDef(src);out.id=uniqueId(src.id);out.name=String(src.name==null?(shapePresetInfo(out.type).label+' '+(i+1)):src.name);return out;
  });
}

/* Пользователь (владелец, 3 октября 2026): «вряд ли нужны скилы и прочее —
   нужен пользователь, пароль и уровень доступа выбором галочек». Навыки,
   станция по умолчанию и роли убраны: их читал только сам экран Users.
   Осталось два входа, оба необязательны, у одного человека могут быть оба
   (мастер цеха):
   · офис — пароль от 8 символов и галочки разделов меню (access): раздела
     без галочки нет в меню, и он не открывается; галочек нет — в офис не
     входит. Уровней «смотреть / править» нет — владелец выбрал «видит / не
     видит»;
   · станция — личный номер (No.) и PIN, на любой станции, и на двух сразу:
     «он может быть на двух станциях одновременно ответственным». PIN пуст —
     на станцию не входит. */
/* Ключи прав (USER_SECTIONS), проверка accessCan и секреты — erp/access. */
/* Роли до 3 октября 2026 переносятся в галочки один раз. Прав тогда не
   проверял никто, офисные роли видели всё — и получают все разделы: пока
   владелец сам не снимет галочки, ничего не меняется. Shop и неизвестная
   роль — без офиса: права не повышаем. */
const LEGACY_OFFICE_ROLES=['Sales','Accounting','Admin','Owner','Продажи','Бухгалтер','Админ','Владелец'];
function normalizeUsers(){
 if(!Array.isArray(DB.user))DB.user=[];
 DB.user=DB.user.filter(u=>u&&typeof u==='object');
 const profileIds=new Set();
 DB.user.forEach(u=>{
  if(!/^view-[A-Za-z0-9-]+$/.test(u.viewProfileId||'')||profileIds.has(u.viewProfileId))u.viewProfileId='view-'+crypto.randomUUID();
  profileIds.add(u.viewProfileId);
  u.name=String(u.name==null?'':u.name);
  /* Вход на сервер (erp/cloud-access): почта, строчными. */
  if(u.email!=null){u.email=String(u.email).trim().toLowerCase();if(!u.email)delete u.email;}
  const access=Array.isArray(u.access)?u.access:LEGACY_OFFICE_ROLES.includes(u.role)?USER_SECTIONS:[];
  u.access=USER_SECTIONS.filter(k=>access.includes(k));
  delete u.role;delete u.skills;delete u.station;delete u.workPosition;
  /* Пароль офиса и PIN станции — только отпечатки (erp/access). */
  secretsNormalize(u);
  /* Версия записи: команды (erp/users/commands) повышают её на каждой
     правке; форма, открытая на старой версии, не перезапишет новую. */
  u.rev=Number.isInteger(u.rev)&&u.rev>0?u.rev:1;
 });
 /* Личный номер — «пользователь» на станции: номер + PIN, имён на экране нет
    (владелец, 2 октября 2026: «один пользователь может работать на разных
    станциях»). Номер у каждого свой; нет или повтор — следующий свободный. */
 const nos=new Set();
 DB.user.forEach(u=>{const n=Number(u.no);u.no=Number.isInteger(n)&&n>0&&n<10000&&!nos.has(n)?n:0;if(u.no)nos.add(u.no);});
 let next=1;DB.user.forEach(u=>{if(u.no)return;while(nos.has(next))next++;u.no=next;nos.add(next);});
 /* Дверь не запирается: офис есть, а раздел Users не видит никто — людей
    больше некому завести и некому вернуть галочки. Тогда Users получает
    первый по номеру офисный. Экран Users такого сохранить не даёт; это на
    случай импорта чужого файла. */
 const office=DB.user.filter(userOffice);
 if(office.length&&!office.some(u=>u.access.includes('users'))){const first=office.reduce((a,b)=>b.no<a.no?b:a);first.access=USER_SECTIONS.filter(k=>k==='users'||first.access.includes(k));first.rev++;}
}
function userNoText(u){return u&&u.no?String(u.no).padStart(2,'0'):'';}
/* =====================================================================
   ПЕРЕСЕВ СПРАВОЧНИКОВ

   Проблема, которую это чинит: mergeState при загрузке делает DB[k]=v, то есть
   сохранённый массив ЦЕЛИКОМ заменяет заводскую заготовку. Значит правка сида
   в коде до работающего браузера не доезжает никогда — там лежат старые данные,
   и они переживают любую заливку. Экспорт с импортом не помогает: из своего же
   JSON приедут те же старые записи.

   Решение: у данных есть версия справочников. Если она отстала — справочные
   таблицы заменяются заводскими, а рабочие данные (пользователи, клиенты,
   заказы, чертежи) не трогаются вообще.

   Версия живёт В ДАННЫХ, а не в localStorage: тогда чужой импорт со старым
   каталогом тоже пересеется, а это именно то поведение, которое нужно.

   ОГРАНИЧЕНИЕ, ЗНАТЬ ОБЯЗАТЕЛЬНО: пересев затирает ручные правки справочников.
   Пока экрана справочников нет, править их можно только на экране Производства,
   и цена невелика. Как появится Master Data (Этап 5) — заменить на слияние по
   коду: свои строки пользователя оставлять, заводские обновлять.
   ===================================================================== */
/* `level` из списка ушёл вместе с таблицей: шагом маршрута теперь является
   сама СТАНЦИЯ, и держать рядом второй справочник тех же одиннадцати строк
   означало бы два источника правды. На его место встали три новые таблицы
   цеха — операции, рабочие места и терминалы (см. erp/shopfloor/data). */
/* `spandrelProduct` из списка пересева УБРАН, как в своё время `glassSheet`.
   Требование владельца 10 сентября 2026 — «сделай мне мастер-дату максимально
   от тебя не зависящую» — означает, что заведённые им позиции обязаны пережить
   обновление. Пересев заменяет таблицу заводской целиком, то есть стёр бы и
   его цены, и его собственные строки. Недостающие заводские позиции вместо
   этого доливаются по id в normalizeMasterData.

   Палитры `spandrelColour` здесь нет по той же причине и с рождения. */
const REFERENCE_TABLES=['station','terminal','glassProduct','heatTreatment','spacerVariant','gasProduct','sealantProduct','interlayerProduct'];
/* 2 → 3: у сохранённых данных под ключом `station` лежат СТАНКИ прежней
   модели. Пересев меняет там смысл таблицы, а не только её содержимое,
   поэтому версия обязана подняться — иначе браузер пользователя навсегда
   останется со станками там, где код ждёт шаги маршрута.

   3 → 4: каталог стекла перестал быть шестнадцатью выдуманными заглушками —
   в `glassProduct` встали 511 реальных позиций, и схема записи изменилась
   целиком: подложка, режим закалки, правило поверхности, единицы хранения и
   продажи, оптика IGDB. Поставка при этом уехала в отдельную таблицу
   `glassSheet`. Без подъёма версии браузер пользователя остался бы со
   старыми заглушками, а конфигуратор — с шестнадцатью строками выбора.

   `glassSheet` в списке пересева НЕТ намеренно: там лежат цены и сроки,
   введённые руками, а пересев заменяет таблицу заводской — то есть стёр бы
   их при следующем же подъёме версии. Заводского содержимого у поставки не
   бывает (см. erp/masterdata/glass).

   4 → 5: в `spacerVariant` встали все семь систем рамок со складским рядом
   размеров — было восемь позиций двух систем. Появились семейство (на нём
   висит цена) и ФАКТИЧЕСКАЯ толщина, отдельная от номинала: 7/16 у Aluminum
   11.1 мм, а у Black Warm Edge 11.5, и общая толщина пакета считалась по
   номиналу, то есть занижалась. В `sealantProduct` добавлен полисульфид —
   базовый вторичный герметик прайса, без которого самый ходовой вариант не
   заносился вообще.

   5 → 6: плёнки разбиты по исполнению (SGP Ultra Clear · Clear · Frosted,
   EVA Ultra Clear · Clear · Frosted White · Milky Way) и получили цену за слой;
   у фрита и спандрела появилась надбавка за sq ft.

   6 → 7: появилась полировка склеенной кромки — операция `lami_polish` рядом с
   уже заведённой `cnc_lami_polish`, обе на полировочных местах и ЧПУ. Вместе с
   ними приехала таблица припуска `edgeAllowance`: цифры съёма перестали быть
   ветками в коде и правятся в Справочниках. У ламината припуск меряется по
   ПЛИТЕ, а не по суммарной толщине склейки, — до этой версии 6+6 резался на
   четверть дюйма крупнее, а 3+3, 10+10 и 12+12 не резались вовсе. */
/* 7 → 8: цена фрита была выдумана. Владелец 10 сентября 2026, увидев её в
   справочнике: «3,1 для всего фрита делай 5, я указал с головы». Заодно
   `fritProduct` и `spandrelProduct` выведены из пересева насовсем, а цифровая
   печать выключена: «пока не работает». */
/* 8 → 9: станция `FAB` упразднена, вместо неё DRILL и CNC; операция
   `fabrication` распущена на семь настоящих работ; `arris_hand` и
   `arris_machine` сведены в одну `arris`. Станции получили габаритное
   ограничение — засев 144 × 100″ по решению владельца, замер за ним.

   Версия обязана подняться: у сохранённого браузера в `station` лежит FAB, а в
   `operation` — коды, которых в коде больше нет. Пересев заменяет эти таблицы
   заводскими целиком, и это здесь правильно: станции и операции владелец руками
   не заводил, в отличие от цен и габаритов, которые пересев бережёт отдельно. */
const REFERENCE_VERSION=9;
let referenceReseeded=false;
/* Версия справочников обязана быть целым числом: из руками правленного JSON
   она приезжала строкой или мусором, и сравнение `have>=REFERENCE_VERSION`
   тихо давало не тот ответ. Раньше эта строка жила в normalizeStations —
   таблица уехала в erp/shopfloor, проверка осталась здесь. */
function normalizeRefVersion(){
 const rv=+DB.refVersion;DB.refVersion=isFinite(rv)&&Number.isInteger(rv)&&rv>0?rv:0;
}
/* hadSaved — были ли в браузере сохранённые данные. Нужен ТОЛЬКО для
   уведомления: на чистой установке пересев тоже проходит (версия 0 → 2), но
   говорить «справочники обновлены» там не о чем, ничего не заменялось. */
function reseedReferenceTables(hadSaved){
 const have=Number.isInteger(+DB.refVersion)?+DB.refVersion:0;
 if(have>=REFERENCE_VERSION)return false;
 const done=[];
 /* Фактические толщины рамок вводит пользователь руками — заводскими данными
    они пустые. Пересев меняет СОСТАВ таблицы, но введённое стирать нельзя: это
    ровно та причина, по которой glassSheet вообще не пересевается. Ключ — id
    рамки, поэтому правка переживает и добавление новых позиций. */
 /* Габариты станций снимают в цеху рулеткой. Пересев меняет СОСТАВ таблицы,
    но снятое стирать нельзя — та же причина, что у толщин рамок ниже. Ключ —
    код станции. Засев переживает пересев только вместе с пометкой о замере:
    непроверенное число возвращать незачем, его вернёт сам засев. */
 const keptStationSize={};
 (Array.isArray(DB.station)?DB.station:[]).forEach(x=>{
  if(!x||!x.code||x.sizeMeasured!==true)return;
  const w=+x.maxW,l=+x.maxL;
  if(isFinite(w)&&w>0||isFinite(l)&&l>0)keptStationSize[x.code]={maxW:isFinite(w)&&w>0?w:null,maxL:isFinite(l)&&l>0?l:null};
 });
 const keptSpacerMm={};
 (Array.isArray(DB.spacerVariant)?DB.spacerVariant:[]).forEach(x=>{
  const mm=x&&+x.thicknessMm;
  if(x&&x.id&&isFinite(mm)&&mm>0)keptSpacerMm[x.id]=mm;
 });
 REFERENCE_TABLES.forEach(k=>{if(Array.isArray(DEFAULT[k])){DB[k]=JSON.parse(JSON.stringify(DEFAULT[k]));done.push(k);}});
 /* Припуск пересевается СЛИЯНИЕМ по id, а не заменой. Владельцу прямо сказано
    править эту таблицу, поэтому список REFERENCE_TABLES ей не подходит: он
    стирает и правленые значения, и заведённые вручную строки. Диапазон и
    подпись — «личность» строки и обновляются; само значение припуска
    принадлежит цеху и переживает пересев. */
 if(typeof reseedEdgeAllowance==='function'){reseedEdgeAllowance();done.push('edgeAllowance');}
 (Array.isArray(DB.spacerVariant)?DB.spacerVariant:[]).forEach(x=>{if(x&&keptSpacerMm[x.id]!=null)x.thicknessMm=keptSpacerMm[x.id];});
 (Array.isArray(DB.station)?DB.station:[]).forEach(x=>{
  const kept=x&&keptStationSize[x.code];if(!kept)return;
  if(kept.maxW!=null)x.maxW=kept.maxW;
  if(kept.maxL!=null)x.maxL=kept.maxL;
  x.sizeMeasured=true;
 });
 /* Разовая правка выдуманной цены. Фрит из REFERENCE_TABLES выведен, поэтому
    пересев его не заменяет — но один раз, при подъёме версии, подменить
    ИМЕННО плейсхолдер 3.10 обязан: иначе неверная цена так и осталась бы в уже
    работающем браузере, а владелец видел бы её как настоящую. Сравнение идёт с
    конкретным старым значением: цену, введённую руками, трогать нельзя. */
 if(have<8){
  (Array.isArray(DB.fritProduct)?DB.fritProduct:[]).forEach(x=>{
   if(x&&+x.salePrice===3.1)x.salePrice=5.00;
  });
  done.push('fritProduct price 3.10 → 5.00');
  /* Переименование силиконового спандрела в Opaci-Coat жило здесь и у
     владельца не сработало: его браузер стоял на версии 8 раньше, чем правку
     дописали под `have<8`. Переехало в DATA_FIXES ниже — там номер свой. */
 }
 DB.refVersion=REFERENCE_VERSION;
 referenceReseeded=!!hadSaved;
 console.info('reference tables reseeded '+have+' \u2192 '+REFERENCE_VERSION+': '+done.join(', '));
 return true;
}
/* \u0420\u0430\u0437\u043e\u0432\u044b\u0435 \u043f\u0440\u0430\u0432\u043a\u0438 \u0434\u0430\u043d\u043d\u044b\u0445, \u043a\u043e\u0442\u043e\u0440\u044b\u0435 \u0443\u0436\u0435 \u043b\u0435\u0436\u0430\u0442 \u0432 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0435.

   13 \u0441\u0435\u043d\u0442\u044f\u0431\u0440\u044f 2026, \u043d\u0430 \u0432\u044b\u0433\u0440\u0443\u0437\u043a\u0435 \u0432\u043b\u0430\u0434\u0435\u043b\u044c\u0446\u0430: \u043f\u0435\u0440\u0435\u0434\u0435\u043b\u043a\u0430 \u0440\u0430\u0431\u043e\u0442 \u043e\u0442 11 \u0441\u0435\u043d\u0442\u044f\u0431\u0440\u044f \u0434\u043e
   \u0435\u0433\u043e \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0430 \u043d\u0435 \u0434\u043e\u0435\u0445\u0430\u043b\u0430 \u2014 \u0443 24 \u0440\u0430\u0431\u043e\u0442 \u043f\u0443\u0441\u0442\u0430\u044f \u0441\u0442\u0430\u043d\u0446\u0438\u044f, \u0430 \u0432\u044b\u043a\u043b\u044e\u0447\u0435\u043d\u043d\u0430\u044f \u0438\u043c \u043f\u043e\u043b\u043e\u0441\u0430
   \u043e\u0442\u0432\u0435\u0440\u0441\u0442\u0438\u0439 1-1/16\u2033\u20132\u2033 \u043f\u0440\u043e\u0434\u043e\u043b\u0436\u0430\u043b\u0430 \u0441\u0447\u0438\u0442\u0430\u0442\u044c. \u0414\u043e\u043b\u0438\u0432 \u043f\u043e id \u0414\u041e\u0411\u0410\u0412\u041b\u042f\u0415\u0422 \u043d\u0435\u0434\u043e\u0441\u0442\u0430\u044e\u0449\u0438\u0435
   \u0437\u0430\u0432\u043e\u0434\u0441\u043a\u0438\u0435 \u0441\u0442\u0440\u043e\u043a\u0438, \u043d\u043e \u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u044e\u0449\u0438\u0435 \u043d\u0435 \u043c\u0435\u043d\u044f\u0435\u0442, \u0438 \u0440\u0430\u0437\u043e\u0432\u043e\u0439 \u043f\u0440\u0430\u0432\u043a\u0438 \u043f\u043e\u0434 \u0442\u0443
   \u043f\u0435\u0440\u0435\u0434\u0435\u043b\u043a\u0443 \u043d\u0435 \u043d\u0430\u043f\u0438\u0441\u0430\u043b\u0438.

   \u041f\u043e\u0447\u0435\u043c\u0443 \u043d\u0435 \u043f\u043e\u0434 \u043d\u043e\u043c\u0435\u0440\u043e\u043c REFERENCE_VERSION, \u043a\u0430\u043a \u0446\u0435\u043d\u0430 \u0444\u0440\u0438\u0442\u0430 \u0432\u044b\u0448\u0435. \u041f\u043e\u0434\u044a\u0451\u043c \u0432\u0435\u0440\u0441\u0438\u0438
   \u043f\u0435\u0440\u0435\u0441\u0435\u0432\u0430\u0435\u0442 \u0432\u043e\u0441\u0435\u043c\u044c \u0442\u0430\u0431\u043b\u0438\u0446 \u0446\u0435\u043b\u0438\u043a\u043e\u043c, \u0438 \u043d\u0430 \u0442\u0435\u0445 \u0436\u0435 \u0434\u0430\u043d\u043d\u044b\u0445 \u0432\u043b\u0430\u0434\u0435\u043b\u044c\u0446\u0430 \u043e\u043d \u0441\u0442\u0451\u0440 \u0431\u044b
   \u0435\u0433\u043e \u0441\u043e\u0431\u0441\u0442\u0432\u0435\u043d\u043d\u0443\u044e \u0440\u0430\u043c\u043a\u0443 Black Warm Edge 16/16\u2033 \u0438 \u0432\u0435\u0440\u043d\u0443\u043b \u0431\u044b Hot Melt, \u043a\u043e\u0442\u043e\u0440\u044b\u0439
   \u0432\u043b\u0430\u0434\u0435\u043b\u0435\u0446 \u0443\u0434\u0430\u043b\u0438\u043b. \u041f\u0435\u0440\u0435\u0441\u0435\u0432 \u0438 \u0440\u0430\u0437\u043e\u0432\u0430\u044f \u043f\u0440\u0430\u0432\u043a\u0430 \u2014 \u0440\u0430\u0437\u043d\u044b\u0435 \u0432\u0435\u0449\u0438 \u0441 \u0440\u0430\u0437\u043d\u044b\u043c\u0438 \u043d\u043e\u043c\u0435\u0440\u0430\u043c\u0438.

   \u0421\u0442\u0440\u043e\u043a\u0430 \u043f\u0440\u0430\u0432\u043a\u0438: \u043d\u043e\u043c\u0435\u0440 \u00b7 \u0442\u0430\u0431\u043b\u0438\u0446\u0430 \u00b7 \u0441\u0442\u0440\u043e\u043a\u0430 (`*` \u2014 \u043b\u044e\u0431\u0430\u044f, \u0443 \u043a\u043e\u0442\u043e\u0440\u043e\u0439 \u0435\u0441\u0442\u044c
   \u0437\u0430\u0432\u043e\u0434\u0441\u043a\u043e\u0439 \u0434\u0432\u043e\u0439\u043d\u0438\u043a) \u00b7 \u0437\u043d\u0430\u0447\u0435\u043d\u0438\u044f, \u043a\u043e\u0442\u043e\u0440\u044b\u0435 \u043e\u0431\u044f\u0437\u0430\u043d\u044b \u0435\u0449\u0451 \u0441\u0442\u043e\u044f\u0442\u044c \u00b7 \u043f\u043e\u043b\u044f, \u043a\u043e\u0442\u043e\u0440\u044b\u0435
   \u0431\u0435\u0440\u0443\u0442\u0441\u044f \u0438\u0437 \u0437\u0430\u0432\u043e\u0434\u0441\u043a\u043e\u0439 \u0441\u0442\u0440\u043e\u043a\u0438 DEFAULT. \u041f\u0440\u0430\u0432\u0438\u0442\u0441\u044f \u0442\u043e\u043b\u044c\u043a\u043e \u043d\u0435\u0442\u0440\u043e\u043d\u0443\u0442\u043e\u0435: \u0441\u0432\u043e\u0451
   \u0437\u043d\u0430\u0447\u0435\u043d\u0438\u0435 \u0432\u043b\u0430\u0434\u0435\u043b\u0435\u0446 \u043c\u043e\u0433 \u0443\u0436\u0435 \u0432\u043f\u0438\u0441\u0430\u0442\u044c. \u041d\u043e\u043c\u0435\u0440 \u0436\u0438\u0432\u0451\u0442 \u0412 \u0414\u0410\u041d\u041d\u042b\u0425 (`DB.dataFix`),
   \u043f\u043e\u044d\u0442\u043e\u043c\u0443 \u0441\u0442\u0430\u0440\u044b\u0439 \u0444\u0430\u0439\u043b Export JSON \u043f\u043e\u043b\u0443\u0447\u0430\u0435\u0442 \u043f\u0440\u0430\u0432\u043a\u0443 \u043d\u0430 \u0438\u043c\u043f\u043e\u0440\u0442\u0435, \u0430 \u0432\u044b\u043f\u043e\u043b\u043d\u0435\u043d\u043d\u0430\u044f
   \u043f\u0440\u0430\u0432\u043a\u0430 \u043d\u0435 \u043f\u043e\u0432\u0442\u043e\u0440\u044f\u0435\u0442\u0441\u044f \u2014 \u0432\u0435\u0440\u043d\u0451\u0442 \u0432\u043b\u0430\u0434\u0435\u043b\u0435\u0446 \u043f\u043e\u043b\u043e\u0441\u0443 \u043e\u0431\u0440\u0430\u0442\u043d\u043e, \u043e\u043d\u0430 \u043e\u0441\u0442\u0430\u043d\u0435\u0442\u0441\u044f. */
const DATA_FIXES=[
 /* \u0420\u0430\u0431\u043e\u0442\u0430 \u043d\u0435\u0441\u0451\u0442 \u0441\u0442\u0430\u043d\u0446\u0438\u044e \u0441 11 \u0441\u0435\u043d\u0442\u044f\u0431\u0440\u044f. \u0423 \u0441\u0442\u0440\u043e\u043a, \u0437\u0430\u0432\u0435\u0434\u0451\u043d\u043d\u044b\u0445 \u0440\u0430\u043d\u044c\u0448\u0435, \u0435\u0451 \u043d\u0435\u0442. */
 [1,'serviceRate','*',{station:''},['station']],
 /* \u041f\u043e\u043b\u043e\u0441\u0443 \u0432\u044b\u043a\u043b\u044e\u0447\u0438\u043b \u0432\u043b\u0430\u0434\u0435\u043b\u0435\u0446 11 \u0441\u0435\u043d\u0442\u044f\u0431\u0440\u044f. \u041f\u0440\u0430\u0432\u043b\u0435\u043d\u0443\u044e \u0438\u043c \u0446\u0435\u043d\u0443 \u043d\u0435 \u0442\u0440\u043e\u0433\u0430\u0435\u043c. */
 [1,'serviceRate','hole:1-2',{active:true,tiers:[{id:'6',from:null,to:7,price:6},{id:'8-10',from:8,to:11,price:7},{id:'12-19',from:12,to:19,price:8}]},['active']],
 /* \u0411\u0440\u0435\u043d\u0434 ICD \u043d\u0430 \u0441\u0438\u043b\u0438\u043a\u043e\u043d\u043e\u0432\u043e\u043c \u0441\u043f\u0430\u043d\u0434\u0440\u0435\u043b\u0435 \u2014 \u0441\u043c. \u0431\u043b\u043e\u043a `have<8` \u0432\u044b\u0448\u0435. */
 [1,'spandrelProduct','SPAN-SILICONE',{name:'Silicone Spandrel'},['name']],
 [1,'spandrelProduct','SPAN-SILICONE',{supplier:''},['supplier']],
 /* Полировка склеенной кромки идёт ПОСЛЕ ламинации. Без признака печатный
    лист ставил её в маршруте до склейки. Только две строки и только если
    момент маршрута ещё заводской: `*` здесь переписал бы этап у любой работы,
    которой владелец поставил свой. */
 [1,'serviceRate','lamiPolish',{afterMerge:false,stage:'pre_temper'},['afterMerge','stage']],
 [1,'serviceRate','cncLamiPolish',{afterMerge:false,stage:'pre_temper'},['afterMerge','stage']],
 /* Заводские примечания, написанные до удаления русского интерфейса. Экраны
    Production и Works показывали их по-русски. Только дословно заводской
    текст: своё примечание владелец вправе писать на каком угодно языке. */
 ...['режется только отожжённое стекло',
  'услуги: arris · polish · cnc shape polish · miter · bevel · lami polish',
  'петли · клемы · патчи · отверстия до 1 3/4" · ручной нотч. Свёрл крупнее в цеху нет',
  'нотч на ЧПУ · внутренние вырезы · радиусы · отверстия свыше 1 3/4"',
  'услуги: ceramic frit (3 узора) · digital ceramic print',
  'услуги: tempering · heat strengthening · heat soak. Вся механика до неё',
  'позиция в маршруте зависит от того, есть ли термообработка',
  'услуги: opaci-coat standard/custom · backpainting',
  'lead time 3 дня, у остальных 1. Точка слияния компонентов',
  'мойка входит в операцию. Точка слияния компонентов',
  'включает монтаж — развести при проектировании отгрузки'].map(note=>[1,'station','*',{note},['note']]),
 ...['притупление контур не съедает','по толщине ПЛИТЫ','толстое стекло с большим съёмом',
  'склеенная кромка, по толщине ПЛИТЫ'].map(note=>[1,'edgeAllowance','*',{note},['note']]),
 ...['Одна ставка на любую толщину склейки','Прайс: POLISH LAMI GLASS',
  'Считается по ДЕЛЕНИЯМ, а не по длине бара','Надбавка за фигурную единицу, по billable area',
  'По периметру готового контура, не по площади'].map(note=>[1,'serviceRate','*',{note},['note']]),
 /* Подкатегория плёнки — её семейство. Строки, заведённые до общей шапки
    материала, получили пустую, и на экране Materials плёнки стояли без EVA/SGP. */
 [1,'interlayerProduct','*',{subcategory:''},['subcategory']],
 /* Цвета ICD Opaci-Coat принадлежат силиконовому спандрелу. Пустая ссылка
    означает «доступен любому типу», и керамическому предлагались краски ICD. */
 [1,'spandrelColour','*',{productId:''},['productId']],
 /* Цифровая керамическая печать заведена выключенной: «пока не работает».
    В браузере, где строка уже была, она оставалась в выборе заказа. */
 [1,'fritProduct','FRIT-DIGITAL',{active:true},['active']],
 /* Номер 2 · 13 сентября 2026. Заводские примечания каталога стекла были
    по-русски и видны в форме правки стекла. Каталог переведён в
    templates/GLASS_PRODUCTS.csv, а у браузера, где стекло уже лежит, текст
    меняется здесь — только дословно заводской. */
 ...['ПОКУПНОЙ ламинат — не наше производство. Поставщика и размер листа заполнить.',
  'парная версия по закалке, оптика общая с близнецом',
  'производитель рекомендует #4, допускается #3',
  'два покрытия на одном листе: #1 и #2 — лист ставится наружным · добавлено после твоей выгрузки — код переименуй по своей конвенции'
 ].map(note=>[2,'glassProduct','*',{note},['note']]),
 /* Номер 3 · 14 сентября 2026. Ставка Heat Soak была пустой, и счёт не брал
    её из прайса вовсе. Владелец: $5 за ft² на любую толщину. Только если цена
    ещё пустая — свою владелец мог уже вписать. */
 [3,'serviceRate','heat_soak',{tiers:[{id:'flat',from:null,to:null,price:null}],unit:'pc'},['tiers','unit']],
 /* Номер 4 · 29 сентября 2026. EDGE разделена по станкам цеха (владелец:
    «полировки 3, аррисинга 2», бевелинг, майтер, CNC Shape Polish — на CNC).
    Работа переезжает, только если стоит на EDGE, — свою станцию владелец мог
    уже выбрать. Станции, причины брака и сканы — sfSplitEdgeFix. `miter` —
    одна митра вместо двух с 27.11.2026 (serviceRateMiterMerge). */
 ...['roughArris','flatPolish','cncShapePolish','miter225','miter45','miter','lamiPolish','cncLamiPolish','bevel:3-8','bevel:9-15','bevel:16-19','bevel']
  .map(id=>[4,'serviceRate',id,{station:'EDGE'},['station']]),
 /* Номер 5 · 29 сентября 2026. Припуск CNC Shape Polish по плите ламината —
    1/4″, как у одинарного стекла (владелец). Только если стоит заводское
    1/16 или 1/8 — своё значение цех мог уже вписать. */
 [5,'edgeAllowance','ALW-CNCSHAPEPOLISH-LAMI-3-6',{allowance:'1/16'},['allowance','note']],
 [5,'edgeAllowance','ALW-CNCSHAPEPOLISH-LAMI-8-1000',{allowance:'1/8'},['allowance','note']],
 /* Номер 13 · 8 декабря 2026. Заводское имя станции DRILL осталось русским
    («Сверловка») и было видно в Production и Data. Только дословно заводское —
    своё имя владелец мог уже вписать. */
 [13,'station','DRILL',{name:'Сверловка'},['name']]
];
/* Номера правок кодом (не строкой таблицы): 4 — sfSplitEdgeFix, 6 —
   приоритет раскроя, 7 — стекло COG, 8 — прайс заказа, 9 — количества работ
   в строке, 10 — наш код стекла в PO поставщику, 11 — геометрия лайтов для
   веса в строке, 12 — минимум площади у каждого айтема и работы, 14 — заметка
   заказа на бланках клиенту (applyDataFixes). */
const DATA_FIX_VERSION=DATA_FIXES.reduce((m,f)=>Math.max(m,f[0]),14);
function applyDataFixes(){
 const have=Number.isInteger(+DB.dataFix)&&+DB.dataFix>0?+DB.dataFix:0;
 if(have>=DATA_FIX_VERSION)return false;
 const keyOf=r=>r&&(r.id||r.code)||'',same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 let changed=0;
 DATA_FIXES.forEach(f=>{
  const table=f[1],id=f[2],when=f[3],fields=f[4];
  if(f[0]<=have||!Array.isArray(DB[table])||!Array.isArray(DEFAULT[table]))return;
  DB[table].forEach(row=>{
   if(!row||typeof row!=='object'||(id!=='*'&&keyOf(row)!==id))return;
   const seed=keyOf(row)&&DEFAULT[table].find(s=>keyOf(s)===keyOf(row));
   if(!seed||!Object.keys(when).every(k=>same(row[k],when[k])))return;
   fields.forEach(k=>{if(seed[k]!==undefined&&!same(row[k],seed[k])){row[k]=JSON.parse(JSON.stringify(seed[k]));changed++;}});
  });
 });
 if(have<4&&typeof sfSplitEdgeFix==='function')changed+=sfSplitEdgeFix();
 /* Номер 6 · 4 октября 2026. Приоритет раскроя перевёрнут: 10 — самый
    срочный (был 1). Старые значения владелец велел обнулить: «то, что в
    старых листах, удаляй, не переживай… всегда обнуляй». */
 if(have<6)(DB.cutPlan||[]).forEach(p=>{const set=p&&p.settings;if(set&&typeof set==='object')Object.values(set).forEach(o=>{if(o&&typeof o==='object'&&'priority' in o){delete o.priority;changed++;}});});
 /* Номер 7 · 14 октября 2026. Стекло COG 3–19 мм (без резки) в сохранённый
    каталог: только недостающие позиции — пересев каталога стёр бы правки
    владельца, а позицию с тем же кодом он мог завести сам. */
 if(have<7&&Array.isArray(DB.glassProduct)&&typeof glassCogProducts==='function')glassCogProducts().forEach(p=>{
  if(!DB.glassProduct.some(x=>x&&(x.id===p.id||String(x.code).toUpperCase()===p.code.toUpperCase()))){DB.glassProduct.push(p);changed++;}
 });
 /* Номер 8 · 20 октября 2026. Цена заказа — на день сохранения (владелец:
    «при сохранении цена фиксируется»). Заказам и квотам, сохранённым раньше,
    — цены, которые в них видны сейчас: ни одна сумма не сдвигается. */
 if(have<8&&typeof salesPriceBookOf==='function')(DB.salesOrder||[]).forEach(o=>{if(o&&typeof o==='object'&&!o.priceBook){try{o.priceBook=salesPriceBookOf(o);changed++;}catch(e){console.warn('price book '+(o.businessNumber||o.id)+': '+e.message);}}});
 /* Номер 9 · 27 октября 2026. Количества работ и площадь позиции — в строке
    (sales/line-measure): заказам, сохранённым раньше, — по их фигурам сейчас,
    ни одна сумма не сдвигается. Квоты — тоже. Указатели (фигуры по номеру) —
    на всю правку, как на отрисовку: на годе это секунды, а не минута. */
 if(have<9&&typeof salesMeasureWrite==='function')readScope(()=>(DB.salesOrder||[]).forEach(o=>{if(o&&typeof o==='object'&&Array.isArray(o.lines)){try{salesMeasureWrite(o);changed++;}catch(e){console.warn('measure '+(o.businessNumber||o.id)+': '+e.message);}}}));
 /* Номер 10 · 29 октября 2026. Поставщику — Name, не наш код (владелец:
    «поставщики пусть будет имя тоже»): строка Glass code в PO выключается
    один раз; включить обратно можно в Customize. */
 if(have<10&&DB.purchaseDocumentOptions&&DB.purchaseDocumentOptions.productCode===true){DB.purchaseDocumentOptions.productCode=false;changed++;}
 /* Номер 11 · 30 октября 2026. Геометрия лайтов для веса — в записи строки
    (line.measure.lites, пункт 14): владелец — «если данные с фигуры уже
    получены, зачем её пересчитывать». Только строкам, чья запись верна. */
 if(have<11&&typeof salesLineLiteGeo==='function')readScope(()=>(DB.salesOrder||[]).forEach(o=>{if(o&&typeof o==='object'&&Array.isArray(o.lines))o.lines.forEach(l=>{if(!l||!l.measure||l.measure.lites)return;try{if(salesMeasureFor(l,o)){l.measure.lites=salesLineLiteGeo(l,o);changed++;}}catch(e){console.warn('lites '+(o.businessNumber||o.id)+': '+e.message);}});}));
 /* Номер 12 · 17 ноября 2026. Общего минимума площади больше нет (владелец:
    «минимальную задаёт айтем, то что в заказе — главнее»): своё число у
    каждого айтема и работы за ft². Стёклам, плёнкам, обвязке, фриту,
    спандрелу и работам за ft² — 4, распоркам — 1; только пустым: своё число
    владелец мог уже вписать. Общая надбавка Minimum area выключается.
    Сохранённые заказы держат свой снимок (priceBook) и не меняются. */
 if(have<12){
  const area=x=>{const u=typeof mdUnit==='function'?mdUnit(x.salesUnit):null;return !x.salesUnit||!!u&&u.calc==='area';};
  ['glassProduct','interlayerProduct','gasProduct','sealantProduct','iguPart','fritProduct','spandrelProduct','spacerVariant'].forEach(t=>(Array.isArray(DB[t])?DB[t]:[]).forEach(x=>{
   if(x&&typeof x==='object'&&x.minAreaFt2==null&&area(x)){x.minAreaFt2=t==='spacerVariant'?1:4;changed++;}}));
  (DB.serviceRate||[]).forEach(w=>{
   if(!w||typeof w!=='object')return;
   if(w.rule&&w.rule.kind==='minArea'){if(w.active!==false){w.active=false;changed++;}return;}
   if(!w.rule&&w.unit==='ft²'&&w.minAreaFt2==null){w.minAreaFt2=4;changed++;}
  });
 }
 /* Номер 14 · 24 декабря 2026. Заметка заказа клиенту не печатается (владелец:
    «клиенту такое не показывать»). Набор, сохранённый Save as default раньше,
    держит её галочку — снимается один раз; вернуть можно в Customize. */
 if(have<14&&DB.documentSettings&&typeof DB.documentSettings==='object')['quote','proforma','confirmation','invoice'].forEach(k=>{const o=DB.documentSettings[k];if(o&&o.notes===true){o.notes=false;changed++;}});
 DB.dataFix=DATA_FIX_VERSION;
 console.info('data fixes '+have+' \u2192 '+DATA_FIX_VERSION+': '+changed+' values');
 return true;
}
function salesSkillOpen(id){subtab=id;sEdit=null;sDraft=null;render();}
function salesSkillCards(){
 const cards=[
  {id:'shape', icon:'shape', title:'Production Shape', desc:'finished geometry · features · edgework · cutting', meta:'schema v2 · fail closed'}
 ];
 return `<div class="skill-card-grid sales-skill-grid">${cards.map(c=>`<button type="button" class="skill-card ${subtab===c.id?'active':''}" ${onAct('click',salesSkillOpen,String(c.id))}><div class="skill-card-icon">${ico(c.icon)}</div><div class="skill-card-body"><b>${c.title}</b><small>${c.desc}</small><div class="skill-card-meta"><span class="pill ${subtab===c.id?'ok':'info'}">${c.meta}</span></div></div></button>`).join('')}</div>`;
}

/* B8 · демо-пользователи. Прототип стартовал с пустым DB.user, и вход
   проверить было не на ком. Трое офисных с разными галочками; на станцию
   никто из них не входит — PIN пуст. Пароль каждый задаёт при первом входе.
   Имена латиницей: имя пользователя — данные, переводчик их не трогает, и
   русское имя осталось бы русским в английском интерфейсе. */
const DEMO_USERS=[
 {name:'Demo Sales',access:['sales','optimization','production','shipping','customers','dashboard']},
 {name:'Demo Accounting',access:['sales','finance','customers','dashboard']},
 {name:'Demo Owner',access:USER_SECTIONS}
];
const DEMO_USERS_KEY='glazing_system_demo_users_v1';
/* Засев ОДИН раз на браузер. Отметка живёт в localStorage, а не в DB, потому
   что это свойство установки, а не данных: иначе удалённые демо-записи
   возвращались бы после каждого F5, а импорт чужого экспорта засевал бы их
   заново поверх настоящих людей. */
function seedDemoUsers(){
 try{if(localStorage.getItem(DEMO_USERS_KEY))return false;localStorage.setItem(DEMO_USERS_KEY,'1');}catch(e){return false;}
 if(!Array.isArray(DB.user)||DB.user.length)return false;
 DB.user=JSON.parse(JSON.stringify(DEMO_USERS));
 /* Засев идёт после нормализации — id входа (viewProfileId) нужен сразу,
    а не после F5: по нему входят в офис и на станцию. */
 normalizeUsers();
 return true;
}

/* Справочники цеха — станции, операции, рабочие места и терминалы — живут в
   erp/shopfloor/data.js и дописываются в DEFAULT оттуда: там же лежит разбор,
   почему их четыре, а не одна таблица.
   Здесь остаётся только то, что к цеху не относится. */
const DEFAULT={
 user:[],
 /* НУЛЬ, а не текущая версия, и это не описка. mergeState копирует только те
    ключи, которые ЕСТЬ в сохранённых данных: у старого браузера refVersion нет
    вовсе, значение из DEFAULT остаётся нетронутым. Поставь сюда 2 — и данные
    без версии выглядели бы уже актуальными, пересев не сработал бы никогда
    ровно там, где он и нужен. Ноль означает «версия неизвестна». */
 refVersion:0,
 /* Номер разовой правки данных — ноль по той же причине, что и у версии
    справочников выше: у браузера без этого ключа правка обязана сработать. */
 dataFix:0,
 /* Форм по умолчанию нет. Демо-прямоугольник был тестовым балластом: тянулся
    за каждым новым запуском и мозолил глаза в списке. Форма заводится из
    строки заказа или из рабочего места Configurators. */
 shapeDef:[]
};
let DB=JSON.parse(JSON.stringify(DEFAULT)), dirty=false;
